import { auth, clerkClient } from "@clerk/nextjs/server";

export type OrganizationMember = {
  clerkOrgId: string;
  clerkUserId: string;
  role: string;
  isAdmin: boolean;
};

export type CurrentOrganizationMember =
  | { status: "signed_out" }
  | { status: "no_organization" }
  | { status: "not_member" }
  | { status: "member"; member: OrganizationMember };

export async function getOrganizationMembership(
  clerkOrgId: string,
  clerkUserId: string,
): Promise<OrganizationMember | null> {
  if (!clerkOrgId.trim() || !clerkUserId.trim()) {
    throw new Error("Clerk organization and user IDs are required");
  }

  const client = await clerkClient();
  const memberships = await client.organizations.getOrganizationMembershipList({
    organizationId: clerkOrgId,
    userId: [clerkUserId],
    limit: 1,
  });
  if (memberships.data.length === 0) return null;

  const membership = memberships.data[0];
  if (
    memberships.data.length !== 1 ||
    membership.organization.id !== clerkOrgId ||
    membership.publicUserData?.userId !== clerkUserId
  ) {
    throw new Error("Unexpected Clerk organization membership response");
  }

  return {
    clerkOrgId,
    clerkUserId,
    role: membership.role,
    isAdmin: membership.role === "org:admin",
  };
}

export async function getCurrentOrganizationMember(): Promise<CurrentOrganizationMember> {
  const { userId, orgId } = await auth();
  if (!userId) return { status: "signed_out" };
  if (!orgId) return { status: "no_organization" };

  const member = await getOrganizationMembership(orgId, userId);
  return member ? { status: "member", member } : { status: "not_member" };
}
