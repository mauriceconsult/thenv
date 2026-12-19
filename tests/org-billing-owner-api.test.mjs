import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET, POST } from "../app/api/org-billing/owner/route";

const deps = vi.hoisted(() => ({
  caller: vi.fn(), ownerMembership: vi.fn(), resolve: vi.fn(), enabled: vi.fn(), config: vi.fn(),
  transaction: vi.fn(), findOwner: vi.fn(), findMapping: vi.fn(), upsertOwner: vi.fn(), audit: vi.fn(),
}));
vi.mock("../lib/org-billing/clerk", () => ({ getCurrentOrganizationMember: deps.caller, getOrganizationMembership: deps.ownerMembership }));
vi.mock("../lib/org-billing/manager-user-resolver", () => ({ resolveManagerUserId: deps.resolve }));
vi.mock("../lib/maxintel-server", () => ({ chatEnabled: deps.enabled, assertMaxintelConfigured: deps.config }));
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
  deps.ownerMembership.mockResolvedValue({ displayName: "Owner Name" });
  deps.resolve.mockResolvedValue(managerId);
  deps.enabled.mockReturnValue(true);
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
])("denies unauthorized owner reads and writes", async (auth, status, code) => {
  deps.caller.mockResolvedValue(auth);
  for (const response of [await GET(), await POST(request())]) {
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  }
  expect(deps.findOwner).not.toHaveBeenCalled();
  expect(deps.transaction).not.toHaveBeenCalled();
});

test("verified members can read only the safe owner summary", async () => {
  deps.caller.mockResolvedValue({ status: "member", member: { ...caller, role: "org:member", isAdmin: false } });
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_owner", billingOwnerManagerUserId: managerId });
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(body).toEqual({ ownerName: "Owner Name", ownerIsMember: true, chatSetUp: true });
  expect(JSON.stringify(body)).not.toContain(managerId);
  expect(JSON.stringify(body)).not.toContain("@");
  expect(JSON.stringify(body)).not.toContain("user_owner");
  expect(deps.findOwner).toHaveBeenCalledWith({
    where: { clerkOrgId: "org_current" }, select: { billingOwnerClerkUserId: true, billingOwnerManagerUserId: true },
  });
  expect(deps.ownerMembership).toHaveBeenCalledWith("org_current", "user_owner");
});

test("non-admin members cannot assign an owner", async () => {
  deps.caller.mockResolvedValue({ status: "member", member: { ...caller, role: "org:member", isAdmin: false } });
  const response = await POST(request());
  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: "forbidden" });
  expect(deps.transaction).not.toHaveBeenCalled();
});

test("reports a departed owner without disclosing their identity", async () => {
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_owner", billingOwnerManagerUserId: managerId });
  deps.ownerMembership.mockResolvedValue(null);
  expect(await (await GET()).json()).toEqual({ ownerName: null, ownerIsMember: false, chatSetUp: false });
  expect(deps.resolve).not.toHaveBeenCalled();
});

test("does not report chat as set up when the production guard is off", async () => {
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_owner", billingOwnerManagerUserId: managerId });
  deps.enabled.mockReturnValue(false);
  expect(await (await GET()).json()).toEqual({ ownerName: "Owner Name", ownerIsMember: true, chatSetUp: false });
  expect(deps.resolve).not.toHaveBeenCalled();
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

test.each([
  [null, "owner_not_found"],
  [{ managerUserId: managerId, needsReview: true }, "mapping_needs_review"],
])(
  "distinguishes missing from unreviewed mappings", async (mapping, code) => {
    deps.findMapping.mockResolvedValue(mapping);
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code });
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
