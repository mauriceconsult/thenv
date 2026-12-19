import { db } from "../db";
import { getCurrentOrganizationMember, getOrganizationMembership } from "./clerk";
import { resolveManagerUserId } from "./manager-user-resolver";

export type AccessDenied = {
  status:
    | "signed_out"
    | "no_organization"
    | "not_member"
    | "no_owner"
    | "owner_not_member"
    | "owner_not_found";
};

export type OwnerChatAccess = {
  status: "ok";
  clerkOrgId: string;
  callerClerkUserId: string;
  ownerClerkUserId: string;
  ownerManagerUserId: string;
};

export async function getOwnerChatAccess(): Promise<OwnerChatAccess | AccessDenied> {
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerManagerUserId)) {
    throw new Error("Stored Manager user ID is not a UUID");
  }

  return {
    status: "ok",
    clerkOrgId,
    callerClerkUserId: clerkUserId,
    ownerClerkUserId,
    ownerManagerUserId,
  };
}

export async function runWithOwnerChatAccess<T>(
  startChat: (access: OwnerChatAccess) => Promise<T>,
): Promise<AccessDenied | { status: "ok"; result: T }> {
  const access = await getOwnerChatAccess();
  if (access.status !== "ok") return access;
  return { status: "ok", result: await startChat(access) };
}
