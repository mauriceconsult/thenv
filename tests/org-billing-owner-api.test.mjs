import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET, POST } from "../app/api/org-billing/owner/route";

const deps = vi.hoisted(() => ({
  caller: vi.fn(), transaction: vi.fn(), findOwner: vi.fn(), findMapping: vi.fn(), upsertOwner: vi.fn(), audit: vi.fn(),
}));
vi.mock("../lib/org-billing/clerk", () => ({ getCurrentOrganizationMember: deps.caller }));
vi.mock("../lib/db", () => ({
  db: { orgBillingOwner: { findUnique: deps.findOwner }, $transaction: deps.transaction },
}));

const managerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const caller = { clerkOrgId: "org_current", clerkUserId: "user_admin", role: "org:admin", isAdmin: true };
const tx = {
  clerkManagerUserMapping: { findUnique: deps.findMapping },
  orgBillingOwner: { findUnique: deps.findOwner, upsert: deps.upsertOwner },
  orgBillingAudit: { create: deps.audit },
};
function request(body = {}, path = "/api/org-billing/owner") {
  return new Request("https://example.test" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.caller.mockResolvedValue({ status: "member", member: caller });
  deps.findMapping.mockResolvedValue({ managerUserId: managerId, needsReview: false });
  deps.findOwner.mockResolvedValue(null);
  deps.transaction.mockImplementation(async (operation) => operation(tx));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected external request"));
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test.each([
  [{ status: "signed_out" }, 401, "signed_out"],
  [{ status: "no_organization" }, 403, "no_organization"],
  [{ status: "not_member" }, 403, "not_member"],
  [{ status: "member", member: { ...caller, role: "org:member", isAdmin: false } }, 403, "forbidden"],
])("denies unauthorized owner reads and writes", async (auth, status, code) => {
  deps.caller.mockResolvedValue(auth);
  for (const response of [await GET(), await POST(request())]) {
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  }
  expect(deps.findOwner).not.toHaveBeenCalled();
  expect(deps.transaction).not.toHaveBeenCalled();
});

test("returns the active organization's owner without exposing a Manager UUID", async () => {
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_owner" });
  const response = await GET();
  expect(await response.json()).toEqual({ ownerClerkUserId: "user_owner" });
  expect(deps.findOwner).toHaveBeenCalledWith({
    where: { clerkOrgId: "org_current" }, select: { billingOwnerClerkUserId: true },
  });
});

test("assigns the authenticated admin using the reviewed mapping and writes an audit in the transaction", async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ownerClerkUserId: "user_admin", changed: true });
  expect(deps.transaction.mock.calls[0][1]).toEqual({ isolationLevel: "Serializable" });
  expect(deps.findMapping).toHaveBeenCalledWith({
    where: { clerkUserId: "user_admin" }, select: { managerUserId: true, needsReview: true },
  });
  expect(deps.upsertOwner).toHaveBeenCalledWith({
    where: { clerkOrgId: "org_current" },
    create: { clerkOrgId: "org_current", billingOwnerClerkUserId: "user_admin", billingOwnerManagerUserId: managerId },
    update: { billingOwnerClerkUserId: "user_admin", billingOwnerManagerUserId: managerId },
  });
  expect(deps.audit).toHaveBeenCalledWith({ data: {
    clerkOrgId: "org_current", action: "owner_assigned", actorClerkUserId: "user_admin",
    targetClerkUserId: "user_admin", managerUserId: managerId,
  } });
});

test("allows an admin to transfer ownership only to themselves", async () => {
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_previous", billingOwnerManagerUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
  expect((await POST(request())).status).toBe(200);
  expect(deps.upsertOwner.mock.calls[0][0].update.billingOwnerClerkUserId).toBe("user_admin");
});

test("does not write or audit an unchanged assignment", async () => {
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_admin", billingOwnerManagerUserId: managerId });
  expect(await (await POST(request())).json()).toEqual({ ownerClerkUserId: "user_admin", changed: false });
  expect(deps.upsertOwner).not.toHaveBeenCalled();
  expect(deps.audit).not.toHaveBeenCalled();
});

test.each([null, { managerUserId: managerId, needsReview: true }])(
  "rejects missing or unreviewed mappings", async (mapping) => {
    deps.findMapping.mockResolvedValue(mapping);
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "owner_not_found" });
    expect(deps.upsertOwner).not.toHaveBeenCalled();
    expect(deps.audit).not.toHaveBeenCalled();
  },
);

test.each([
  [{ clerkUserId: "user_other" }, "/api/org-billing/owner"],
  [{ managerUserId: managerId }, "/api/org-billing/owner"],
  [{ orgId: "org_other" }, "/api/org-billing/owner"],
  [{}, "/api/org-billing/owner?userId=user_other"],
])("rejects caller-supplied identity and organization fields", async (body, path) => {
  expect((await POST(request(body, path))).status).toBe(400);
  expect(deps.transaction).not.toHaveBeenCalled();
});

test("fails closed if the audit write fails", async () => {
  deps.audit.mockRejectedValue(new Error("audit unavailable"));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "owner_unavailable" });
});
