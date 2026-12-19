import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { importMappings } from "../scripts/import-maxintel-mappings.mjs";

const repoRoot = process.cwd();
const managerA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const managerB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const rows = [
  { clerkUserId: "user_a", managerUserId: managerA, email: "a@example.test" },
  { clerkUserId: "user_b", managerUserId: managerB, email: "b@example.test" },
];
let directory;
let prisma;
let tx;

function writeInput(name, value) {
  const file = path.join(directory, name);
  const content = typeof value === "string" ? value : JSON.stringify(value) + "\n";
  fs.writeFileSync(file, content, { encoding: "utf8", flag: "wx" });
  const bytes = fs.readFileSync(file);
  if (bytes.includes(0) || bytes.includes(13) || bytes.toString("utf8") !== content) throw new Error("Invalid test input");
  return file;
}
function reportPath(name = "report.json") { return path.join(directory, name); }
function readReport(file) {
  const bytes = fs.readFileSync(file);
  expect(bytes.includes(0)).toBe(false);
  expect(bytes.includes(13)).toBe(false);
  return JSON.parse(bytes.toString("utf8"));
}

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "maxnovate-import-test-"));
  tx = {
    clerkManagerUserMapping: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
    maxintelMappingAudit: { create: vi.fn() },
  };
  prisma = {
    clerkManagerUserMapping: { findMany: vi.fn().mockResolvedValue([]) },
    $transaction: vi.fn(async (operation) => operation(tx)),
  };
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected external request"));
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  for (const name of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, name));
  fs.rmdirSync(directory);
});

test("dry-run is the default, performs no database writes, and produces a report", async () => {
  const inputPath = writeInput("reviewed.json", rows);
  const target = reportPath();
  const result = await importMappings({ inputPath, reportPath: target, prisma, repoRoot });
  expect(result).toMatchObject({ mode: "dry-run", status: "ready", appliedRows: 0, totalRows: 2, unresolved: [] });
  expect(readReport(target)).toEqual(result);
  expect(prisma.clerkManagerUserMapping.findMany).toHaveBeenCalledOnce();
  expect(prisma.$transaction).not.toHaveBeenCalled();
  expect(tx.clerkManagerUserMapping.create).not.toHaveBeenCalled();
  expect(tx.maxintelMappingAudit.create).not.toHaveBeenCalled();
});

test("reports duplicates on either side and rejects the whole apply batch", async () => {
  const inputPath = writeInput("reviewed.json", [rows[0], { ...rows[1], clerkUserId: "user_a" }, { ...rows[1], managerUserId: managerA.toUpperCase() }]);
  const target = reportPath();
  const result = await importMappings({ inputPath, reportPath: target, prisma, repoRoot, apply: true, actor: "operator" });
  expect(result.status).toBe("rejected");
  expect(result.unresolved).toEqual([
    { row: 1, reasons: ["duplicate_clerk_user_id", "duplicate_manager_user_id"] },
    { row: 2, reasons: ["duplicate_clerk_user_id"] },
    { row: 3, reasons: ["duplicate_manager_user_id"] },
  ]);
  expect(readReport(target)).toEqual(result);
  expect(prisma.$transaction).not.toHaveBeenCalled();
  expect(tx.clerkManagerUserMapping.create).not.toHaveBeenCalled();
});

test("rejects database conflicts on either ID without overwriting any mapping", async () => {
  tx.clerkManagerUserMapping.findMany.mockResolvedValue([
    { clerkUserId: "user_a", managerUserId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
    { clerkUserId: "user_other", managerUserId: managerB.toUpperCase() },
  ]);
  const target = reportPath();
  const result = await importMappings({ inputPath: writeInput("reviewed.json", rows), reportPath: target, prisma, repoRoot, apply: true, actor: "operator" });
  expect(result.status).toBe("rejected");
  expect(result.unresolved).toEqual([
    { row: 1, reasons: ["existing_clerk_user_id"] },
    { row: 2, reasons: ["existing_manager_user_id"] },
  ]);
  expect(readReport(target)).toEqual(result);
  expect(prisma.$transaction).toHaveBeenCalledOnce();
  expect(tx.clerkManagerUserMapping.create).not.toHaveBeenCalled();
  expect(tx.maxintelMappingAudit.create).not.toHaveBeenCalled();
});

test("writes all mappings and corresponding audit rows in one serializable transaction", async () => {
  const target = reportPath();
  const result = await importMappings({ inputPath: writeInput("reviewed.json", rows), reportPath: target, prisma, repoRoot, apply: true, actor: " operator " });
  expect(result).toMatchObject({ status: "applied", appliedRows: 2, unresolved: [] });
  expect(prisma.$transaction).toHaveBeenCalledOnce();
  expect(prisma.$transaction.mock.calls[0][1]).toEqual({ isolationLevel: "Serializable" });
  expect(tx.clerkManagerUserMapping.create).toHaveBeenCalledTimes(2);
  expect(tx.maxintelMappingAudit.create).toHaveBeenCalledTimes(2);
  expect(tx.maxintelMappingAudit.create.mock.calls.map(([arg]) => arg.data)).toEqual(rows.map((row) => ({
    action: "import_applied", clerkUserId: row.clerkUserId, managerUserId: row.managerUserId,
    source: "import_script", actor: "operator", batchId: result.batchId,
  })));
  expect(readReport(target)).toEqual(result);
});

test("requires an operator label before any apply or report write", async () => {
  const target = reportPath();
  await expect(importMappings({ inputPath: writeInput("reviewed.json", rows), reportPath: target, prisma, repoRoot, apply: true })).rejects.toThrow("operator label");
  expect(fs.existsSync(target)).toBe(false);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

test("validates every row and reports invalid rows", async () => {
  const target = reportPath();
  const input = [rows[0], { clerkUserId: "bad", managerUserId: "bad", email: "bad" }];
  const result = await importMappings({ inputPath: writeInput("reviewed.json", input), reportPath: target, prisma, repoRoot, apply: true, actor: "operator" });
  expect(result.status).toBe("rejected");
  expect(result.unresolved).toEqual([{ row: 1, reasons: ["batch_not_applied"] }, { row: 2, reasons: ["invalid_row"] }]);
  expect(readReport(target)).toEqual(result);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

test("accepts reviewed CSV input with quoted fields", async () => {
  const csv = 'clerkUserId,managerUserId,email\nuser_a,' + managerA + ',"a@example.test"\n';
  const result = await importMappings({ inputPath: writeInput("reviewed.csv", csv), reportPath: reportPath(), prisma, repoRoot });
  expect(result).toMatchObject({ status: "ready", totalRows: 1, unresolved: [] });
});

test("fails closed and reports a transaction failure", async () => {
  tx.maxintelMappingAudit.create.mockRejectedValue(new Error("sensitive database detail"));
  const target = reportPath();
  await expect(importMappings({ inputPath: writeInput("reviewed.json", rows), reportPath: target, prisma, repoRoot, apply: true, actor: "operator" })).rejects.toThrow();
  expect(readReport(target)).toMatchObject({ status: "failed", error: "input_or_database_failure", appliedRows: 0 });
  expect(fs.readFileSync(target, "utf8")).not.toContain("sensitive database detail");
});

test("does not overwrite a report or permit one inside the repository", async () => {
  const inputPath = writeInput("reviewed.json", rows);
  const existing = writeInput("existing.json", "preserve\n");
  await expect(importMappings({ inputPath, reportPath: existing, prisma, repoRoot })).rejects.toThrow();
  expect(fs.readFileSync(existing, "utf8")).toBe("preserve\n");
  const internal = path.join(repoRoot, "tests", "not-created-import-report.json");
  expect(fs.existsSync(internal)).toBe(false);
  await expect(importMappings({ inputPath, reportPath: internal, prisma, repoRoot })).rejects.toThrow("outside the repository");
  expect(fs.existsSync(internal)).toBe(false);
});

test("CLI rejects --apply without --actor before connecting", () => {
  const inputPath = writeInput("reviewed.json", rows);
  const result = spawnSync(process.execPath, ["scripts/import-maxintel-mappings.mjs", inputPath, "--report", reportPath(), "--apply"], { cwd: repoRoot, encoding: "utf8" });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Import failed");
  expect(fs.existsSync(reportPath())).toBe(false);
});

test("request-path code does not import the standalone importer", () => {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "app", "lib", "pages", "proxy.ts"]).toString("utf8").split("\0").filter(Boolean);
  for (const file of files) {
    if (![".ts", ".tsx", ".js", ".jsx", ".mjs"].includes(path.extname(file))) continue;
    expect(fs.readFileSync(file, "utf8"), file).not.toContain("import-maxintel-mappings");
  }
});
