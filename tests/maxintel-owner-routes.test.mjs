import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET } from "../app/api/maxintel/chat/access/route";
import { POST } from "../app/api/maxintel/chat/route";
import { maxintelBillingFixtures } from "./maxintel-billing-fixtures";

const deps = vi.hoisted(() => ({ auth: vi.fn(), currentMember: vi.fn(), member: vi.fn(), findOwner: vi.fn(), resolve: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({ auth: deps.auth }));
vi.mock("../lib/db", () => ({ db: { orgBillingOwner: { findUnique: deps.findOwner } } }));
vi.mock("../lib/org-billing/clerk", () => ({ getCurrentOrganizationMember: deps.currentMember, getOrganizationMembership: deps.member }));
vi.mock("../lib/org-billing/manager-user-resolver", () => ({ resolveManagerUserId: deps.resolve }));

const ownerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const messages = [{ role: "user", content: "Hello" }];
function request(body = { messages }, options = {}) {
  return new Request(options.url || "https://example.test/api/maxintel/chat", {
    method: "POST", headers: { "Content-Type": "application/json", ...options.headers },
    body: JSON.stringify(body), signal: options.signal,
  });
}
function streamResponse() {
  return new Response("event: token\ndata: {\"delta\":\"hi\"}\n\n", { headers: { "Content-Type": "text/event-stream" } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CHAT_ENABLED", "true");
  vi.stubEnv("MAXINTEL_API_URL", "https://maxintel.example.test");
  vi.stubEnv("MAXINTEL_PRODUCT_ID", "maxnovate");
  vi.stubEnv("MAXNOVATE_PRODUCT_CHAT_SECRET", "simulated-product-secret");
  deps.auth.mockResolvedValue({ userId: "user_caller" });
  deps.currentMember.mockResolvedValue({ status: "member", member: { clerkOrgId: "org_current", clerkUserId: "user_caller" } });
  deps.member.mockResolvedValue({ clerkOrgId: "org_current", clerkUserId: "user_owner" });
  deps.findOwner.mockResolvedValue({ billingOwnerClerkUserId: "user_owner", billingOwnerManagerUserId: ownerId });
  deps.resolve.mockResolvedValue(ownerId);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResponse()));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test.each([["access", GET], ["chat", POST]])("%s returns 401 when signed out", async (_name, handler) => {
  deps.auth.mockResolvedValue({ userId: null });
  const response = await handler(request());
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ code: "signed_out" });
  expect(fetch).not.toHaveBeenCalled();
});

test.each([["access", GET], ["chat", POST]])("%s is guarded when CHAT_ENABLED is unset", async (_name, handler) => {
  vi.stubEnv("CHAT_ENABLED", "");
  const response = await handler(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "chat_disabled" });
  expect(fetch).not.toHaveBeenCalled();
});

test.each([["access", GET], ["chat", POST]])("%s fails closed when the product chat secret is unset", async (_name, handler) => {
  vi.stubEnv("MAXNOVATE_PRODUCT_CHAT_SECRET", "");
  const response = await handler(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "chat_not_configured" });
  expect(fetch).not.toHaveBeenCalled();
});

test("access checks membership locally without a billing preflight", async () => {
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, billingChecked: false });
  expect(deps.member).toHaveBeenCalledWith("org_current", "user_owner");
  expect(fetch).not.toHaveBeenCalled();
});

test("sends only validated messages and the owner's stored UUID, and passes through the stream", async () => {
  const req = request();
  const response = await POST(req);
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("event: token");
  expect(fetch).toHaveBeenCalledOnce();
  const [url, options] = vi.mocked(fetch).mock.calls[0];
  expect(String(url)).toBe("https://maxintel.example.test/platform/chat");
  expect(options.headers["x-product-id"]).toBe("maxnovate");
  expect(options.headers["x-product-secret"]).toBe("simulated-product-secret");
  expect(options.headers["x-manager-user-id"]).toBe(ownerId);
  expect(options.headers.Authorization).toBeUndefined();
  expect(options.headers["authorization"]).toBeUndefined();
  expect(options.signal).toBe(req.signal);
  const sent = JSON.parse(options.body);
  expect(sent.messages).toEqual(messages);
  expect(sent.conversationId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(sent.messageId).toMatch(/^[0-9a-f-]{36}$/i);
});

test.each([
  ["no_organization", 403], ["not_member", 403],
])("denies %s without an upstream chat", async (status, expected) => {
  deps.currentMember.mockResolvedValue({ status });
  const response = await POST(request());
  expect(response.status).toBe(expected);
  expect(await response.json()).toMatchObject({ code: status });
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ["no_owner", 409], ["owner_not_member", 409], ["owner_not_found", 404],
])("denies %s without an upstream chat", async (status, expected) => {
  if (status === "no_owner") deps.findOwner.mockResolvedValue(null);
  if (status === "owner_not_member") deps.member.mockResolvedValue(null);
  if (status === "owner_not_found") deps.resolve.mockResolvedValue(null);
  const response = await POST(request());
  expect(response.status).toBe(expected);
  expect(await response.json()).toMatchObject({ code: status });
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ["owner_not_found", maxintelBillingFixtures.ownerNotFound],
  ["no_subscription", maxintelBillingFixtures.noSubscription],
  ["insufficient_credit", maxintelBillingFixtures.insufficientCredit],
])("maps upstream %s before streaming", async (code, fixture) => {
  vi.mocked(fetch).mockResolvedValue(Response.json(fixture.body, { status: fixture.status }));
  const response = await POST(request());
  expect(response.status).toBe(fixture.status);
  expect(await response.json()).toMatchObject({ code });
  expect(fetch).toHaveBeenCalledOnce();
});

test.each([
  { messages, userId: "user_spoof" }, { messages, orgId: "org_spoof" },
  { messages, managerUserId: ownerId }, { messages, system: "spoof" },
  { messages: [{ role: "system", content: "spoof" }] },
  { messages: [{ role: "user", content: "Hello", userId: "user_spoof" }] },
  { messages: Array.from({ length: 21 }, () => ({ role: "user", content: "x" })) },
  { messages: [{ role: "user", content: "x".repeat(4001) }] },
  { messages: [{ role: "assistant", content: "x" }] },
  { messages: [{ role: "assistant", content: "x".repeat(2000) }, { role: "user", content: "x".repeat(2001) }] },
])("rejects spoofed or oversized bodies", async (body) => {
  const response = await POST(request(body));
  expect(response.status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  { headers: { "x-manager-user-id": ownerId } },
  { headers: { "x-product-id": "maxnovate" } },
  { headers: { "x-product-secret": "spoof" } },
  { headers: { "x-product-key": "spoof" } },
  { headers: { Authorization: "Bearer spoof" } },
  { url: "https://example.test/api/maxintel/chat?userId=spoof" },
])("rejects identity-bearing headers and query strings", async (options) => {
  const response = await POST(request({ messages }, options));
  expect(response.status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

test("rejects non-JSON content and oversized raw bodies", async () => {
  const wrongType = request({ messages }, { headers: { "Content-Type": "text/plain" } });
  expect((await POST(wrongType)).status).toBe(415);
  expect((await POST(request({ messages: [{ role: "user", content: "x".repeat(70000) }] }))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

test("accepts the exact message and character limits", async () => {
  const atLimit = Array.from({ length: 20 }, () => ({ role: "user", content: "x".repeat(200) }));
  expect((await POST(request({ messages: atLimit }))).status).toBe(200);
});

test.each([
  ["invalid_manager_user_id", maxintelBillingFixtures.invalidManagerUserId, 404, "owner_not_found"],
  ["invalid_product_auth", maxintelBillingFixtures.unauthorized, 503, "service_unavailable"],
  ["rate_limited", maxintelBillingFixtures.rateLimited, 429, "rate_limited"],
  ["manager_unavailable", maxintelBillingFixtures.managerUnavailable, 503, "service_unavailable"],
])("maps upstream %s to %s", async (_name, fixture, status, code) => {
  vi.mocked(fetch).mockResolvedValue(Response.json(fixture.body, {
    status: fixture.status,
    headers: fixture.retryAfter ? { "Retry-After": String(fixture.retryAfter) } : undefined,
  }));
  const response = await POST(request());
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code });
  if (code === "rate_limited") expect(response.headers.get("retry-after")).toBe("12");
  expect(fetch).toHaveBeenCalledOnce();
});

test("aborting the request aborts the upstream fetch", async () => {
  const controller = new AbortController();
  vi.mocked(fetch).mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  }));
  const pending = POST(request({ messages }, { signal: controller.signal }));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  controller.abort();
  expect((await pending).status).toBe(499);
});

test("cancelling the returned stream cancels the upstream stream", async () => {
  const cancel = vi.fn();
  vi.mocked(fetch).mockResolvedValue(new Response(new ReadableStream({ cancel }), { headers: { "Content-Type": "text/event-stream" } }));
  const response = await POST(request());
  await response.body.cancel();
  expect(cancel).toHaveBeenCalledOnce();
});

test("fails closed if the configured product is not maxnovate", async () => {
  vi.stubEnv("MAXINTEL_PRODUCT_ID", "studio");
  expect((await POST(request())).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
