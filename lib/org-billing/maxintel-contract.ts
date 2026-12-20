import type { MaxintelChatRequest } from "../maxintel-chat-request";

export type MaxintelBillingResponse =
  | { status: 200 }
  | { status: 400; body: { error: "A valid Manager user ID is required"; code: "invalid_manager_user_id" } }
  | { status: 401; body: { error: "Authentication required"; code: "invalid_product_auth" } }
  | {
      status: 402;
      body:
        | { error: "An active Maxintel subscription is required"; code: "billing_required"; reason: "billing_required" }
        | { error: "Insufficient credits"; code: "insufficient_credit"; reason: "insufficient_credit"; balance?: number; required?: number };
    }
  | { status: 404; body: { error: "User not found"; code: "user_not_found" } }
  | { status: 429; body: { error: "Too many chat requests"; code: "rate_limited" }; retryAfter: number }
  | { status: 503; body: { error: "Billing service is unavailable"; code: "manager_unavailable" } };

export interface MaxintelContract {
  sendChat(managerUserId: string, messages: MaxintelChatRequest["messages"], signal: AbortSignal): Promise<Response>;
}
