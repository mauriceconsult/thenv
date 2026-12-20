import type { MaxintelBillingResponse } from "../lib/org-billing/maxintel-contract";

export const maxintelBillingFixtures = {
  ok: { status: 200 },
  invalidManagerUserId: {
    status: 400,
    body: { error: "A valid Manager user ID is required", code: "invalid_manager_user_id" },
  },
  unauthorized: {
    status: 401,
    body: { error: "Authentication required", code: "invalid_product_auth" },
  },
  noSubscription: {
    status: 402,
    body: { error: "An active Maxintel subscription is required", code: "billing_required", reason: "billing_required" },
  },
  insufficientCredit: {
    status: 402,
    body: { error: "Insufficient credits", code: "insufficient_credit", reason: "insufficient_credit" },
  },
  insufficientCreditWithBalance: {
    status: 402,
    body: { error: "Insufficient credits", code: "insufficient_credit", reason: "insufficient_credit", balance: 1.25, required: 2 },
  },
  ownerNotFound: {
    status: 404,
    body: { error: "User not found", code: "user_not_found" },
  },
  rateLimited: {
    status: 429,
    body: { error: "Too many chat requests", code: "rate_limited" },
    retryAfter: 12,
  },
  managerUnavailable: {
    status: 503,
    body: { error: "Billing service is unavailable", code: "manager_unavailable" },
  },
} satisfies Record<string, MaxintelBillingResponse>;
