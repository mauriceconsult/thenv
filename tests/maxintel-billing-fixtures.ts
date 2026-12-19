import type { MaxintelBillingResponse } from "../lib/org-billing/maxintel-contract";

export const maxintelBillingFixtures = {
  ok: { status: 200 },
  ownerNotFound: {
    status: 404,
    body: { error: "Maxintel account was not found", code: "user_not_found", reason: "user_not_found" },
  },
  noSubscription: {
    status: 402,
    body: { error: "An active Maxintel subscription is required", code: "billing_required", reason: "billing_required" },
  },
  insufficientCredit: {
    status: 402,
    body: { error: "Insufficient credits", code: "insufficient_credit", reason: "insufficient_credit" },
  },
} satisfies Record<string, MaxintelBillingResponse>;
