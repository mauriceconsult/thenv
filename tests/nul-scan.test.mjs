import { execFileSync, spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const excludedDirectories = new Set([".git", ".cache", ".next", "node_modules"]);
const binaryExtensions = new Set([
  ".avif",
  ".bmp",
  ".eot",
  ".gif",
  ".ico",
  ".jpeg",
  ".jpg",
  ".otf",
  ".pdf",
  ".png",
  ".ttf",
  ".wasm",
  ".webp",
  ".woff",
  ".woff2",
]);

function isAllNul(bytes) {
  return bytes.length > 0 && bytes.every((byte) => byte === 0);
}

function isEligible(path) {
  return (
    !path.split("/").some((part) => excludedDirectories.has(part)) &&
    !binaryExtensions.has(extname(path).toLowerCase())
  );
}

function repositoryFiles() {
  const output = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
  );
  const files = [...new Set(output.split("\0").filter(Boolean))].filter(isEligible);
  if (files.length === 0) return files;

  const ignored = spawnSync("git", ["check-ignore", "--no-index", "-z", "--stdin"], {
    cwd: root,
    encoding: "utf8",
    input: `${files.join("\0")}\0`,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (ignored.error) throw ignored.error;
  if (ignored.status !== 0 && ignored.status !== 1) {
    throw new Error(`git check-ignore failed: ${ignored.stderr}`);
  }
  const ignoredFiles = new Set(ignored.stdout.split("\0").filter(Boolean));
  return files.filter((path) => !ignoredFiles.has(path));
}

test("non-empty files consisting entirely of NUL bytes are detected", () => {
  expect(isAllNul(Buffer.from([0, 0]))).toBe(true);
  expect(isAllNul(Buffer.from([0, 1]))).toBe(false);
  expect(isAllNul(Buffer.alloc(0))).toBe(false);
});

test("binary assets and generated cache directories are excluded", () => {
  expect(isEligible("app/icon.png")).toBe(false);
  expect(isEligible("nested/.cache/source.ts")).toBe(false);
  expect(isEligible("node_modules/package/source.ts")).toBe(false);
  expect(isEligible("app/page.tsx")).toBe(true);
});

test("repository files are not entirely NUL", () => {
  const corrupted = repositoryFiles().filter((path) => {
    const fullPath = join(root, path);
    const stat = lstatSync(fullPath, { throwIfNoEntry: false });
    return stat?.isFile() && isAllNul(readFileSync(fullPath));
  });
  expect(corrupted).toEqual([]);
});
