import type { MaxintelChatRequest } from "../maxintel-chat-request";

export type MaxintelBillingResponse =
  | { status: 200 }
  | {
      status: 404;
      body: { error: string; code: "user_not_found"; reason: "user_not_found" };
    }
  | {
      status: 402;
      body:
        | { error: string; code: "billing_required"; reason: "billing_required" }
        | { error: string; code: "insufficient_credit"; reason: "insufficient_credit" };
    };

export interface MaxintelContract {
  sendChat(managerUserId: string, messages: MaxintelChatRequest["messages"], signal: AbortSignal): Promise<Response>;
}
