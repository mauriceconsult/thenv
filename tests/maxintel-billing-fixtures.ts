import type { MaxintelOwnerBillingState } from "../lib/org-billing/maxintel-contract";

export const maxintelBillingFixtures = {
  ok: "ok",
  ownerNotFound: "owner_not_found",
  noSubscription: "no_subscription",
  insufficientCredit: "insufficient_credit",
} satisfies Record<string, MaxintelOwnerBillingState>;
