import { randomUUID } from "node:crypto";
import type { AccessDenied } from "./org-billing/access";
import type { MaxintelContract } from "./org-billing/maxintel-contract";

type ChatFailure = AccessDenied["status"] | "no_subscription" | "insufficient_credit" | "chat_disabled" | "chat_not_configured" | "manager_unavailable";

const failures: Record<ChatFailure, { status: number; error: string }> = {
  signed_out: { status: 401, error: "Authentication required" },
  no_organization: { status: 403, error: "Select an organization" },
  not_member: { status: 403, error: "Organization membership required" },
  no_owner: { status: 409, error: "No billing owner is configured" },
  owner_not_member: { status: 409, error: "Billing owner is not an organization member" },
  owner_not_found: { status: 404, error: "Billing owner account was not found" },
  no_subscription: { status: 402, error: "An active Maxintel subscription is required" },
  insufficient_credit: { status: 402, error: "Insufficient credits" },
  chat_disabled: { status: 503, error: "Chat is disabled" },
  chat_not_configured: { status: 503, error: "Chat is not configured" },
  manager_unavailable: { status: 503, error: "Chat service is unavailable" },
};

export function chatEnabled(): boolean {
  return process.env.CHAT_ENABLED === "true";
}

export function chatFailureResponse(code: ChatFailure): Response {
  const failure = failures[code];
  return Response.json({ error: failure.error, code }, {
    status: failure.status,
    headers: { "Cache-Control": "no-store" },
  });
}

function productConfiguration(): { url: URL; secret: string } {
  const base = process.env.MAXINTEL_API_URL;
  const productId = process.env.MAXINTEL_PRODUCT_ID;
  const secret = process.env.MAXNOVATE_PRODUCT_CHAT_SECRET;
  if (!base || productId !== "maxnovate" || !secret?.trim()) {
    throw new Error("Maxintel product chat is not configured");
  }
  const url = new URL(base);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid Maxintel API URL");
  }
  url.pathname = url.pathname.replace(/\/+$/, "") + "/platform/chat";
  return { url, secret };
}

export function chatSecretConfigured(): boolean {
  return Boolean(process.env.MAXNOVATE_PRODUCT_CHAT_SECRET?.trim());
}

export function assertMaxintelConfigured(): void {
  productConfiguration();
}

export const maxintel: MaxintelContract = {
  async sendChat(managerUserId, messages, signal) {
    const { url, secret } = productConfiguration();
    return fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream, application/json",
        "x-product-id": "maxnovate",
        "x-product-secret": secret,
        "x-manager-user-id": managerUserId,
      },
      body: JSON.stringify({ conversationId: randomUUID(), messageId: randomUUID(), messages }),
      signal,
      cache: "no-store",
    });
  },
};

export async function handleMaxintelChatResponse(upstream: Response): Promise<Response> {
  if (upstream.ok) {
    if (!upstream.body || !upstream.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream")) {
      console.error("[maxintel-chat] Invalid upstream stream response");
      return chatFailureResponse("manager_unavailable");
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type")!,
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      },
    });
  }
  if (upstream.status === 402 || upstream.status === 404) {
    let body: unknown;
    try {
      body = await upstream.json();
    } catch {
      console.error("[maxintel-chat] Invalid upstream billing response");
      return chatFailureResponse("manager_unavailable");
    }
    if (typeof body === "object" && body !== null && "code" in body) {
      if (upstream.status === 404 && body.code === "user_not_found") return chatFailureResponse("owner_not_found");
      if (upstream.status === 402 && body.code === "billing_required") return chatFailureResponse("no_subscription");
      if (upstream.status === 402 && body.code === "insufficient_credit") return chatFailureResponse("insufficient_credit");
    }
  }
  if (upstream.status === 429 || upstream.status === 409 || upstream.status === 502) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "retry-after"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  }
  console.error("[maxintel-chat] Unexpected upstream response");
  return chatFailureResponse("manager_unavailable");
}
