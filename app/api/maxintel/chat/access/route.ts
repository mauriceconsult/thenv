import { auth } from "@clerk/nextjs/server";
import { assertMaxintelConfigured, chatEnabled, chatFailureResponse, chatSecretConfigured } from "../../../../../lib/maxintel-server";
import { getOwnerChatAccess } from "../../../../../lib/org-billing/access";

export async function GET(): Promise<Response> {
  try {
    if (!(await auth()).userId) return chatFailureResponse("signed_out");
  } catch {
    console.error("[maxintel-chat] Authentication unavailable");
    return chatFailureResponse("manager_unavailable");
  }
  if (!chatEnabled()) return chatFailureResponse("chat_disabled");
  if (!chatSecretConfigured()) return chatFailureResponse("chat_not_configured");

  try {
    assertMaxintelConfigured();
    const access = await getOwnerChatAccess();
    if (access.status !== "ok") return chatFailureResponse(access.status);
    return Response.json({ ok: true, billingChecked: false }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    console.error("[maxintel-chat] Access check failed");
    return chatFailureResponse("manager_unavailable");
  }
}
