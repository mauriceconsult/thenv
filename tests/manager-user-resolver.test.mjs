import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { resolveManagerUserId } from "../lib/org-billing/manager-user-resolver";

const prisma = vi.hoisted(() => ({ findUnique: vi.fn() }));

vi.mock("../lib/db", () => ({
  db: { clerkManagerUserMapping: { findUnique: prisma.findUnique } },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(globalThis, "fetch").mockRejectedValue(
    new Error("Unexpected external request"),
  );
});

afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test("resolves an active mapping using the Clerk user ID", async () => {
  prisma.findUnique.mockResolvedValue({
    managerUserId: "manager-user-id",
    needsReview: false,
  });

  await expect(resolveManagerUserId("user_example")).resolves.toBe(
    "manager-user-id",
  );
  expect(prisma.findUnique).toHaveBeenCalledWith({
    where: { clerkUserId: "user_example" },
    select: { managerUserId: true, needsReview: true },
  });
});

test.each([
  ["missing", null],
  ["needs review", { managerUserId: "manager-user-id", needsReview: true }],
])("returns null for a %s mapping", async (_label, mapping) => {
  prisma.findUnique.mockResolvedValue(mapping);
  await expect(resolveManagerUserId("user_example")).resolves.toBeNull();
});

test("propagates database failures", async () => {
  const error = new Error("database unavailable");
  prisma.findUnique.mockRejectedValue(error);
  await expect(resolveManagerUserId("user_example")).rejects.toBe(error);
});

test("rejects an empty Clerk user ID without querying", async () => {
  await expect(resolveManagerUserId("  ")).rejects.toThrow(
    "Clerk user ID is required",
  );
  expect(prisma.findUnique).not.toHaveBeenCalled();
});
