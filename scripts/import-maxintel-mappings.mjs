import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";

const rowSchema = z.object({
  clerkUserId: z.string().trim().regex(/^user_[A-Za-z0-9]+$/).max(128),
  managerUserId: z.string().trim().uuid().transform((value) => value.toLowerCase()),
  email: z.string().trim().email().max(320),
}).strict();
const columns = ["clerkUserId", "managerUserId", "email"];
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseCsv(text) {
  const rows = [];
  let fields = [];
  let field = "";
  let quoted = false;
  let closed = false;
  const finishField = () => { fields.push(field); field = ""; closed = false; };
  const finishRow = () => { finishField(); rows.push(fields); fields = []; };
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (quoted) {
      if (character === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (character === '"') { quoted = false; closed = true; }
      else field += character;
      continue;
    }
    if (character === ",") { finishField(); continue; }
    if (character === "\n" || character === "\r") {
      if (character === "\r" && text[i + 1] === "\n") i++;
      finishRow();
      continue;
    }
    if (closed) throw new Error("Invalid CSV format");
    if (character === '"') {
      if (field) throw new Error("Invalid CSV format");
      quoted = true;
    } else field += character;
  }
  if (quoted) throw new Error("Invalid CSV format");
  if (field || fields.length || closed) finishRow();
  const header = rows.shift();
  if (!header || header.length !== columns.length || new Set(header).size !== columns.length || !columns.every((key) => header.includes(key))) {
    throw new Error("Invalid CSV columns");
  }
  return rows.map((values) => values.length === header.length
    ? Object.fromEntries(header.map((key, index) => [key, values[index]]))
    : null);
}

function loadRows(inputPath) {
  const text = fs.readFileSync(inputPath, "utf8").replace(/^\uFEFF/, "");
  const extension = path.extname(inputPath).toLowerCase();
  const rows = extension === ".json" ? JSON.parse(text) : extension === ".csv" ? parseCsv(text) : null;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Input must contain rows in JSON or CSV format");
  return rows;
}

function openReport(reportPath, repoRoot) {
  const root = fs.realpathSync(repoRoot);
  const parent = fs.realpathSync(path.dirname(path.resolve(reportPath)));
  const target = path.join(parent, path.basename(reportPath));
  const relative = path.relative(root, target);
  if (!relative || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep))) {
    throw new Error("Report must be outside the repository");
  }
  const fd = fs.openSync(target, "wx", 0o600);
  const initial = "{}\n";
  fs.writeSync(fd, initial, 0, "utf8");
  const bytes = fs.readFileSync(target);
  if (bytes.includes(0) || bytes.includes(13) || bytes.toString("utf8") !== initial) throw new Error("Report initialization failed");
  return { fd, target };
}

function writeReport(reportFile, report) {
  const content = JSON.stringify(report, null, 2) + "\n";
  fs.writeSync(reportFile.fd, content, 0, "utf8");
  fs.fsyncSync(reportFile.fd);
  const bytes = fs.readFileSync(reportFile.target);
  if (bytes.includes(0) || bytes.includes(13) || bytes.toString("utf8") !== content) throw new Error("Report verification failed");
}

function addReason(problems, rowNumber, reason) {
  if (!problems.has(rowNumber)) problems.set(rowNumber, new Set());
  problems.get(rowNumber).add(reason);
}

function duplicateReasons(rows, problems) {
  for (const [field, reason] of [["clerkUserId", "duplicate_clerk_user_id"], ["managerUserId", "duplicate_manager_user_id"]]) {
    const seen = new Map();
    for (const row of rows) {
      const earlier = seen.get(row.value[field]);
      if (earlier !== undefined) {
        addReason(problems, earlier, reason);
        addReason(problems, row.number, reason);
      } else seen.set(row.value[field], row.number);
    }
  }
}

async function checkDatabase(client, rows, problems) {
  if (!rows.length) return;
  const existing = await client.clerkManagerUserMapping.findMany({
    where: { OR: [
      { clerkUserId: { in: rows.map((row) => row.value.clerkUserId) } },
      { managerUserId: { in: rows.map((row) => row.value.managerUserId), mode: "insensitive" } },
    ] },
    select: { clerkUserId: true, managerUserId: true },
  });
  const clerkIds = new Set(existing.map((row) => row.clerkUserId));
  const managerIds = new Set(existing.map((row) => row.managerUserId.toLowerCase()));
  for (const row of rows) {
    if (clerkIds.has(row.value.clerkUserId)) addReason(problems, row.number, "existing_clerk_user_id");
    if (managerIds.has(row.value.managerUserId)) addReason(problems, row.number, "existing_manager_user_id");
  }
}

export async function importMappings({ inputPath, reportPath, actor, apply = false, prisma, repoRoot = repositoryRoot }) {
  if (!inputPath || !reportPath || !prisma) throw new Error("Input, report and Prisma client are required");
  if (apply && (typeof actor !== "string" || !actor.trim() || actor.trim().length > 120)) throw new Error("An operator label is required with --apply");
  const reportFile = openReport(reportPath, repoRoot);
  const report = { batchId: randomUUID(), mode: apply ? "apply" : "dry-run", status: "failed", totalRows: 0, appliedRows: 0, unresolved: [] };
  try {
    const input = loadRows(inputPath);
    report.totalRows = input.length;
    const rows = [];
    const problems = new Map();
    input.forEach((value, index) => {
      const number = index + 1;
      const parsed = rowSchema.safeParse(value);
      if (!parsed.success) addReason(problems, number, "invalid_row");
      else rows.push({ number, value: parsed.data });
    });
    duplicateReasons(rows, problems);
    if (apply && problems.size === 0) {
      await prisma.$transaction(async (tx) => {
        await checkDatabase(tx, rows, problems);
        if (problems.size) return;
        for (const row of rows) {
          await tx.clerkManagerUserMapping.create({ data: { ...row.value, needsReview: false } });
          await tx.maxintelMappingAudit.create({ data: {
            action: "import_applied", clerkUserId: row.value.clerkUserId, managerUserId: row.value.managerUserId,
            source: "import_script", actor: actor.trim(), batchId: report.batchId,
          } });
        }
      }, { isolationLevel: "Serializable" });
    } else await checkDatabase(prisma, rows, problems);
    if (problems.size) {
      if (apply) for (const row of rows) if (!problems.has(row.number)) addReason(problems, row.number, "batch_not_applied");
      report.status = "rejected";
      report.unresolved = [...problems].sort((a, b) => a[0] - b[0]).map(([row, reasons]) => ({ row, reasons: [...reasons].sort() }));
    } else {
      report.status = apply ? "applied" : "ready";
      report.appliedRows = apply ? rows.length : 0;
    }
    writeReport(reportFile, report);
    return report;
  } catch (error) {
    report.status = "failed";
    report.error = "input_or_database_failure";
    writeReport(reportFile, report);
    throw error;
  } finally {
    fs.closeSync(reportFile.fd);
  }
}

function parseArguments(args) {
  let inputPath;
  let reportPath;
  let actor;
  let apply = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--apply" && !apply) apply = true;
    else if (arg === "--report" && !reportPath && args[index + 1] && !args[index + 1].startsWith("--")) reportPath = args[++index];
    else if (arg === "--actor" && !actor && args[index + 1] && !args[index + 1].startsWith("--")) actor = args[++index];
    else if (!arg.startsWith("--") && !inputPath) inputPath = arg;
    else throw new Error("Invalid arguments");
  }
  if (!inputPath || !reportPath || (apply && !actor?.trim())) throw new Error("Input, --report and an --actor for --apply are required");
  return { inputPath, reportPath, actor, apply };
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const prisma = new PrismaClient();
  try {
    const report = await importMappings({ ...options, prisma });
    console.log("Import " + report.status + "; unresolved-row report written.");
    if (report.status === "rejected") process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error("Import failed. Check arguments, reviewed input, database and report location.");
    process.exitCode = 1;
  });
}
