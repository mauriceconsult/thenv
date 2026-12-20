import { auth } from "@clerk/nextjs/server";
import { parseMaxintelChatRequest, readMaxintelChatBody } from "../../../../lib/maxintel-chat-request";
import { chatEnabled, chatFailureResponse, chatSecretConfigured, handleMaxintelChatResponse, maxintel } from "../../../../lib/maxintel-server";
import { runWithOwnerChatAccess } from "../../../../lib/org-billing/access";

const identityHeaders = [
  "x-manager-user-id", "x-clerk-user-id", "x-clerk-org-id", "x-org-id", "x-user-id",
  "x-product-id", "x-product-secret", "x-product-key", "authorization",
];

export async function POST(request: Request): Promise<Response> {
  try {
    if (!(await auth()).userId) return chatFailureResponse("signed_out");
  } catch {
    console.error("[maxintel-chat] Authentication unavailable");
    return chatFailureResponse("service_unavailable");
  }
  if (!chatEnabled()) return chatFailureResponse("chat_disabled");
  if (!chatSecretConfigured()) return chatFailureResponse("chat_not_configured");

  if (new URL(request.url).search || identityHeaders.some((name) => request.headers.has(name))) {
    return Response.json({ error: "Invalid request", code: "invalid_request" }, { status: 400 });
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return Response.json({ error: "JSON content type required", code: "invalid_request" }, { status: 415 });
  }
  let raw: string | null;
  try {
    raw = await readMaxintelChatBody(request);
  } catch {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    return Response.json({ error: "Invalid request body", code: "invalid_request" }, { status: 400 });
  }
  if (raw === null) {
    return Response.json({ error: "Invalid request body", code: "invalid_request" }, { status: 400 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON", code: "invalid_request" }, { status: 400 });
  }
  const parsed = parseMaxintelChatRequest(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid chat request", code: "invalid_request" }, { status: 400 });
  }

  try {
    const result = await runWithOwnerChatAccess((access) =>
      maxintel.sendChat(access.ownerManagerUserId, parsed.data.messages, request.signal),
    );
    if (result.status !== "ok") return chatFailureResponse(result.status);
    return await handleMaxintelChatResponse(result.result);
  } catch {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("[maxintel-chat] Chat request failed");
    return chatFailureResponse("service_unavailable");
  }
}
