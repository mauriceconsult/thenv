export type MaxintelOwnerBillingState =
  | "ok"
  | "owner_not_found"
  | "no_subscription"
  | "insufficient_credit";

export interface MaxintelContract {
  checkOwnerBilling(managerUserId: string): Promise<MaxintelOwnerBillingState>;
}
