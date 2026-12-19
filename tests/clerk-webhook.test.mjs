import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../app/api/webhooks/clerk/route";

const deps = vi.hoisted(() => ({
  transaction: vi.fn(), claim: vi.fn(), remove: vi.fn(), mark: vi.fn(),
  findOwners: vi.fn(), clearOwners: vi.fn(), audit: vi.fn(),
}));
vi.mock("../lib/db", () => ({ db: { $transaction: deps.transaction } }));

const key = Buffer.from("test-webhook-signing-key-not-a-secret");
const secret = "whsec_" + key.toString("base64");
const managerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const tx = {
  clerkWebhookEvent: { createMany: deps.claim },
  clerkManagerUserMapping: { deleteMany: deps.remove, updateMany: deps.mark },
  orgBillingOwner: { findMany: deps.findOwners, updateMany: deps.clearOwners },
  orgBillingAudit: { createMany: deps.audit },
};
function signedRequest(event, options = {}) {
  const body = JSON.stringify(event);
  const id = options.id || "msg_test";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", key).update(id + "." + timestamp + "." + body).digest("base64");
  const headers = { "svix-id": id, "svix-timestamp": timestamp };
  if (!options.missing) headers["svix-signature"] = "v1," + (options.invalid ? Buffer.alloc(32).toString("base64") : signature);
  return new NextRequest("https://example.test/api/webhooks/clerk", { method: "POST", headers, body });
}
const updated = {
  type: "user.updated",
  data: { id: "user_owner", primary_email_address_id: "email_primary", email_addresses: [{ id: "email_primary", email_address: "new@example.test" }] },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", secret);
  deps.transaction.mockImplementation(async (operation) => operation(tx));
  deps.claim.mockResolvedValue({ count: 1 });
  deps.findOwners.mockResolvedValue([]);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected external request"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  expect(console.error.mock.calls.flat().map(String).join(" ")).not.toContain(secret);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test.each([{ invalid: true }, { missing: true }])(
  "rejects a bad or missing signature before any database operation", async (options) => {
    const response = await POST(signedRequest(updated, options));
    expect(response.status).toBe(400);
    expect(deps.transaction).not.toHaveBeenCalled();
    expect(deps.claim).not.toHaveBeenCalled();
  },
);

test("uses only the environment signing secret and never logs it", async () => {
  const otherSecret = "whsec_" + Buffer.from("another-fake-signing-key").toString("base64");
  vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", otherSecret);
  expect((await POST(signedRequest(updated))).status).toBe(400);
  expect(deps.transaction).not.toHaveBeenCalled();
  expect(console.error.mock.calls.flat().map(String).join(" ")).not.toContain(otherSecret);
});

test("fails closed without a configured signing secret", async () => {
  vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", "");
  expect((await POST(signedRequest(updated))).status).toBe(503);
  expect(deps.transaction).not.toHaveBeenCalled();
});

test("verifies a real signed update and marks changed emails for review", async () => {
  const response = await POST(signedRequest(updated));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ received: true, duplicate: false });
  expect(deps.transaction.mock.calls[0][1]).toEqual({ isolationLevel: "Serializable" });
  expect(deps.claim).toHaveBeenCalledWith({ data: [{ eventId: "msg_test", eventType: "user.updated" }], skipDuplicates: true });
  expect(deps.mark).toHaveBeenCalledWith({
    where: { clerkUserId: "user_owner", email: { not: "new@example.test" } },
    data: { needsReview: true },
  });
  expect(deps.remove).not.toHaveBeenCalled();
});

test("marks a mapping for review when the primary email is absent", async () => {
  const event = { type: "user.updated", data: { id: "user_owner", primary_email_address_id: null, email_addresses: [] } };
  expect((await POST(signedRequest(event))).status).toBe(200);
  expect(deps.mark).toHaveBeenCalledWith({ where: { clerkUserId: "user_owner" }, data: { needsReview: true } });
});

test("clears mappings and owned organizations on a verified user deletion", async () => {
  deps.findOwners.mockResolvedValue([{ clerkOrgId: "org_one", billingOwnerManagerUserId: managerId }]);
  expect((await POST(signedRequest({ type: "user.deleted", data: { id: "user_owner", deleted: true } }))).status).toBe(200);
  expect(deps.remove).toHaveBeenCalledWith({ where: { clerkUserId: "user_owner" } });
  expect(deps.clearOwners).toHaveBeenCalledWith({
    where: { billingOwnerClerkUserId: "user_owner" },
    data: { billingOwnerClerkUserId: null, billingOwnerManagerUserId: null },
  });
  expect(deps.audit).toHaveBeenCalledWith({ data: [{
    clerkOrgId: "org_one", action: "owner_removed", targetClerkUserId: "user_owner", managerUserId: managerId, reason: "user_deleted",
  }] });
});

test("clears only the removed member's ownership in that organization", async () => {
  deps.findOwners.mockResolvedValue([{ clerkOrgId: "org_one", billingOwnerManagerUserId: managerId }]);
  const event = { type: "organizationMembership.deleted", data: { organization: { id: "org_one" }, public_user_data: { user_id: "user_owner" } } };
  expect((await POST(signedRequest(event))).status).toBe(200);
  expect(deps.clearOwners).toHaveBeenCalledWith({
    where: { clerkOrgId: "org_one", billingOwnerClerkUserId: "user_owner" },
    data: { billingOwnerClerkUserId: null, billingOwnerManagerUserId: null },
  });
  expect(deps.remove).not.toHaveBeenCalled();
  expect(deps.audit.mock.calls[0][0].data[0].reason).toBe("membership_deleted");
});

test("replays with the same event ID do not repeat side effects", async () => {
  deps.claim.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
  expect(await (await POST(signedRequest(updated))).json()).toEqual({ received: true, duplicate: false });
  expect(await (await POST(signedRequest(updated))).json()).toEqual({ received: true, duplicate: true });
  expect(deps.claim).toHaveBeenCalledTimes(2);
  expect(deps.mark).toHaveBeenCalledOnce();
  expect(deps.remove).not.toHaveBeenCalled();
  expect(deps.clearOwners).not.toHaveBeenCalled();
});

test("rejects malformed verified user data before any database operation", async () => {
  const response = await POST(signedRequest({ type: "user.deleted", data: { deleted: true } }));
  expect(response.status).toBe(400);
  expect(deps.transaction).not.toHaveBeenCalled();
});

test("returns a retryable failure if processing fails", async () => {
  deps.mark.mockRejectedValue(new Error("database unavailable"));
  expect((await POST(signedRequest(updated))).status).toBe(503);
});

test("records but does not mutate mappings for other verified events", async () => {
  expect((await POST(signedRequest({ type: "session.created", data: {} }))).status).toBe(200);
  expect(deps.claim).toHaveBeenCalledOnce();
  expect(deps.mark).not.toHaveBeenCalled();
  expect(deps.remove).not.toHaveBeenCalled();
});
