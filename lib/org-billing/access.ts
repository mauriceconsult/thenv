import { db } from "../db";
import { getCurrentOrganizationMember, getOrganizationMembership } from "./clerk";
import { resolveManagerUserId } from "./manager-user-resolver";
import type { MaxintelContract } from "./maxintel-contract";

type AccessDenied = {
  status:
    | "signed_out"
    | "no_organization"
    | "not_member"
    | "no_owner"
    | "owner_not_member"
    | "owner_not_found"
    | "no_subscription"
    | "insufficient_credit";
};

export type OwnerChatAccess = {
  status: "ok";
  clerkOrgId: string;
  callerClerkUserId: string;
  ownerClerkUserId: string;
  ownerManagerUserId: string;
};

export async function getOwnerChatAccess(
  maxintel: MaxintelContract,
): Promise<OwnerChatAccess | AccessDenied> {
  const caller = await getCurrentOrganizationMember();
  if (caller.status !== "member") return { status: caller.status };

  const { clerkOrgId, clerkUserId } = caller.member;
  const owner = await db.orgBillingOwner.findUnique({
    where: { clerkOrgId },
    select: { billingOwnerClerkUserId: true, billingOwnerManagerUserId: true },
  });
  if (!owner?.billingOwnerClerkUserId) return { status: "no_owner" };

  const ownerClerkUserId = owner.billingOwnerClerkUserId;
  const ownerMembership = await getOrganizationMembership(clerkOrgId, ownerClerkUserId);
  if (!ownerMembership) return { status: "owner_not_member" };

  const ownerManagerUserId = await resolveManagerUserId(ownerClerkUserId);
  if (!ownerManagerUserId || ownerManagerUserId !== owner.billingOwnerManagerUserId) {
    return { status: "owner_not_found" };
  }

  const billing = await maxintel.checkOwnerBilling(ownerManagerUserId);
  if (billing.status === 200) {
    return {
      status: "ok",
      clerkOrgId,
      callerClerkUserId: clerkUserId,
      ownerClerkUserId,
      ownerManagerUserId,
    };
  }
  if (billing.status === 404 && billing.body.code === "user_not_found") {
    return { status: "owner_not_found" };
  }
  if (billing.status === 402 && billing.body.code === "billing_required") {
    return { status: "no_subscription" };
  }
  if (billing.status === 402 && billing.body.code === "insufficient_credit") {
    return { status: "insufficient_credit" };
  }
  throw new Error("Unexpected Maxintel billing response");
}

export async function runWithOwnerChatAccess<T>(
  maxintel: MaxintelContract,
  startChat: (access: OwnerChatAccess) => Promise<T>,
): Promise<AccessDenied | { status: "ok"; result: T }> {
  const access = await getOwnerChatAccess(maxintel);
  if (access.status !== "ok") return access;
  return { status: "ok", result: await startChat(access) };
}
