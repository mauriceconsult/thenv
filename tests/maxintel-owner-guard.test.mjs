import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../app/api/maxintel/chat/access/route";
import { POST } from "../app/api/maxintel/chat/route";

const clerk = vi.hoisted(() => ({
  auth: vi.fn(),
  getToken: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: clerk.auth }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(globalThis, "fetch").mockRejectedValue(
    new Error("Unexpected upstream request"),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  ["access", "GET", GET],
  ["chat", "POST", POST],
])("temporary %s owner-billing guard", (_name, method, handler) => {
  test("returns 503 without forwarding signed-in credentials", async () => {
    clerk.auth.mockResolvedValue({
      userId: "user_example",
      getToken: clerk.getToken,
    });
    const request = new Request("https://example.test/api/maxintel/chat", {
      method,
      headers: { Authorization: "Bearer simulated-session" },
    });

    const response = await handler(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "manager_unavailable" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(clerk.auth).not.toHaveBeenCalled();
    expect(clerk.getToken).not.toHaveBeenCalled();
  });
});
