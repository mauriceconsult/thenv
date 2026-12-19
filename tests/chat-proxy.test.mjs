import { expect, test, vi } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: (handler) => handler,
  createRouteMatcher: (patterns) => (request) => patterns.some((pattern) =>
    pattern.endsWith("(.*)")
      ? request.nextUrl.pathname.startsWith(pattern.slice(0, -4))
      : request.nextUrl.pathname === pattern,
  ),
}));
vi.mock("next/server", () => ({
  NextResponse: {
    json: (body, options) => Response.json(body, options),
    redirect: (url) => new Response(null, { status: 307, headers: { Location: url.toString() } }),
  },
}));

import proxy from "../proxy";

function invoke(path, userId = null) {
  const url = new URL(path, "https://example.test");
  return proxy(async () => ({ userId }), { url: url.toString(), nextUrl: url });
}

test("makes the chat page public without exposing chat subpaths", async () => {
  expect(await invoke("/chat")).toBeUndefined();
  const response = await invoke("/chat/private");
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toContain("/sign-in");
});

test.each(["/api/maxintel/chat", "/api/maxintel/chat/access"])(
  "returns JSON 401 for a signed-out request to %s", async (path) => {
    const response = await invoke(path);
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code: "signed_out" });
  },
);

test.each(["/api/maxintel/chat", "/api/maxintel/chat/access"])(
  "lets a signed-in request reach %s", async (path) => {
    expect(await invoke(path, "user_example")).toBeUndefined();
  },
);

test("preserves existing platform and protected-route behavior", async () => {
  expect(await invoke("/api/platform/example")).toBeUndefined();
  const response = await invoke("/api/private");
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toContain("/sign-in");
});
