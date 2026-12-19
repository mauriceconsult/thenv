import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { runWithOwnerChatAccess, type OwnerChatAccess } from "../lib/org-billing/access";
import type { MaxintelContract } from "../lib/org-billing/maxintel-contract";
import { maxintelBillingFixtures } from "./maxintel-billing-fixtures";

const dependencies = vi.hoisted(() => ({
  currentMember: vi.fn(),
  member: vi.fn(),
  findOwner: vi.fn(),
  resolveManagerUserId: vi.fn(),
}));

vi.mock("../lib/db", () => ({
  db: { orgBillingOwner: { findUnique: dependencies.findOwner } },
}));
vi.mock("../lib/org-billing/clerk", () => ({
  getCurrentOrganizationMember: dependencies.currentMember,
  getOrganizationMembership: dependencies.member,
}));
vi.mock("../lib/org-billing/manager-user-resolver", () => ({
  resolveManagerUserId: dependencies.resolveManagerUserId,
}));

const ownerManagerUserId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const maxintel = { checkOwnerBilling: vi.fn<MaxintelContract["checkOwnerBilling"]>() };
const startChat = vi.fn<(access: OwnerChatAccess) => Promise<string>>();

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.currentMember.mockResolvedValue({
    status: "member",
    member: { clerkOrgId: "org_current", clerkUserId: "user_caller", role: "org:member", isAdmin: false },
  });
  dependencies.findOwner.mockResolvedValue({
    billingOwnerClerkUserId: "user_owner",
    billingOwnerManagerUserId: ownerManagerUserId,
  });
  dependencies.member.mockResolvedValue({ clerkOrgId: "org_current", clerkUserId: "user_owner" });
  dependencies.resolveManagerUserId.mockResolvedValue(ownerManagerUserId);
  maxintel.checkOwnerBilling.mockResolvedValue(maxintelBillingFixtures.ok);
  startChat.mockResolvedValue("stream");
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected external request"));
});

afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test("starts chat with the stored owner's validated UUID", async () => {
  await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({
    status: "ok", result: "stream",
  });
  expect(dependencies.currentMember).toHaveBeenCalledOnce();
  expect(dependencies.findOwner).toHaveBeenCalledWith({
    where: { clerkOrgId: "org_current" },
    select: { billingOwnerClerkUserId: true, billingOwnerManagerUserId: true },
  });
  expect(dependencies.member).toHaveBeenCalledWith("org_current", "user_owner");
  expect(dependencies.resolveManagerUserId).toHaveBeenCalledWith("user_owner");
  expect(maxintel.checkOwnerBilling).toHaveBeenCalledWith(ownerManagerUserId);
  expect(startChat).toHaveBeenCalledWith({
    status: "ok", clerkOrgId: "org_current", callerClerkUserId: "user_caller",
    ownerClerkUserId: "user_owner", ownerManagerUserId,
  });
});

test.each(["signed_out", "no_organization", "not_member"] as const)(
  "rejects a caller with status %s before looking up an owner",
  async (status) => {
    dependencies.currentMember.mockResolvedValue({ status });
    await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status });
    expect(dependencies.findOwner).not.toHaveBeenCalled();
    expect(maxintel.checkOwnerBilling).not.toHaveBeenCalled();
    expect(startChat).not.toHaveBeenCalled();
  },
);

test.each([null, { billingOwnerClerkUserId: null, billingOwnerManagerUserId: null }])(
  "returns no_owner when no owner is set",
  async (owner) => {
    dependencies.findOwner.mockResolvedValue(owner);
    await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status: "no_owner" });
    expect(dependencies.member).not.toHaveBeenCalled();
    expect(maxintel.checkOwnerBilling).not.toHaveBeenCalled();
    expect(startChat).not.toHaveBeenCalled();
  },
);

test("returns owner_not_member when the owner has left the organization", async () => {
  dependencies.member.mockResolvedValue(null);
  await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status: "owner_not_member" });
  expect(dependencies.resolveManagerUserId).not.toHaveBeenCalled();
  expect(maxintel.checkOwnerBilling).not.toHaveBeenCalled();
  expect(startChat).not.toHaveBeenCalled();
});

test.each([null, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"])(
  "returns owner_not_found for an absent or mismatched stored mapping",
  async (mapping) => {
    dependencies.resolveManagerUserId.mockResolvedValue(mapping);
    await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status: "owner_not_found" });
    expect(maxintel.checkOwnerBilling).not.toHaveBeenCalled();
    expect(startChat).not.toHaveBeenCalled();
  },
);

test.each([
  ["owner_not_found", maxintelBillingFixtures.ownerNotFound],
  ["no_subscription", maxintelBillingFixtures.noSubscription],
  ["insufficient_credit", maxintelBillingFixtures.insufficientCredit],
] as const)("returns %s without starting chat", async (status, fixture) => {
  maxintel.checkOwnerBilling.mockResolvedValue(fixture);
  await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status });
  expect(maxintel.checkOwnerBilling).toHaveBeenCalledWith(ownerManagerUserId);
  expect(startChat).not.toHaveBeenCalled();
});

test("rechecks owner membership for each chat attempt", async () => {
  dependencies.member.mockResolvedValueOnce({ clerkUserId: "user_owner" }).mockResolvedValueOnce(null);
  await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status: "ok", result: "stream" });
  await expect(runWithOwnerChatAccess(maxintel, startChat)).resolves.toEqual({ status: "owner_not_member" });
  expect(dependencies.member).toHaveBeenCalledTimes(2);
  expect(startChat).toHaveBeenCalledOnce();
});

test("propagates billing failures without starting chat", async () => {
  const error = new Error("billing unavailable");
  maxintel.checkOwnerBilling.mockRejectedValue(error);
  await expect(runWithOwnerChatAccess(maxintel, startChat)).rejects.toBe(error);
  expect(startChat).not.toHaveBeenCalled();
});
