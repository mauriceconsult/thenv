import { db } from "../db";
import { assertMaxintelConfigured, chatEnabled } from "../maxintel-server";
import { getOrganizationMembership } from "./clerk";
import { resolveManagerUserId } from "./manager-user-resolver";

export type OwnerBillingSummary = {
  ownerName: string | null;
  ownerIsMember: boolean;
  chatSetUp: boolean;
};

export async function getOwnerBillingSummary(clerkOrgId: string): Promise<OwnerBillingSummary> {
  const owner = await db.orgBillingOwner.findUnique({
    where: { clerkOrgId },
    select: { billingOwnerClerkUserId: true, billingOwnerManagerUserId: true },
  });
  if (!owner?.billingOwnerClerkUserId) return { ownerName: null, ownerIsMember: false, chatSetUp: false };
  const member = await getOrganizationMembership(clerkOrgId, owner.billingOwnerClerkUserId);
  if (!member) return { ownerName: null, ownerIsMember: false, chatSetUp: false };

  let configured = false;
  if (chatEnabled()) {
    try {
      assertMaxintelConfigured();
      configured = true;
    } catch {
      console.error("[org-billing/owner] Chat configuration unavailable");
    }
  }
  const managerUserId = configured ? await resolveManagerUserId(owner.billingOwnerClerkUserId) : null;
  return {
    ownerName: member.displayName ?? "Organization member",
    ownerIsMember: true,
    chatSetUp: Boolean(configured && managerUserId && managerUserId === owner.billingOwnerManagerUserId),
  };
}
