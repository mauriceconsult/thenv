import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  getCurrentOrganizationMember,
  getOrganizationMembership,
} from "../lib/org-billing/clerk";

const clerk = vi.hoisted(() => ({
  auth: vi.fn(),
  clerkClient: vi.fn(),
  getOrganizationMembershipList: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: clerk.auth,
  clerkClient: clerk.clerkClient,
}));

beforeEach(() => {
  vi.resetAllMocks();
  clerk.clerkClient.mockResolvedValue({
    organizations: {
      getOrganizationMembershipList: clerk.getOrganizationMembershipList,
    },
  });
  vi.spyOn(globalThis, "fetch").mockRejectedValue(
    new Error("Unexpected external request"),
  );
});

afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test("distinguishes signed-out users from users without an active organization", async () => {
  clerk.auth.mockResolvedValueOnce({ userId: null, orgId: null });
  await expect(getCurrentOrganizationMember()).resolves.toEqual({
    status: "signed_out",
  });

  clerk.auth.mockResolvedValueOnce({ userId: "user_caller", orgId: null });
  await expect(getCurrentOrganizationMember()).resolves.toEqual({
    status: "no_organization",
  });
  expect(clerk.clerkClient).not.toHaveBeenCalled();
});

test("uses current Clerk membership rather than the session role", async () => {
  clerk.auth.mockResolvedValue({
    userId: "user_caller",
    orgId: "org_current",
    orgRole: "org:admin",
  });
  clerk.getOrganizationMembershipList.mockResolvedValue({
    data: [{
      organization: { id: "org_current" },
      publicUserData: { userId: "user_caller" },
      role: "org:member",
    }],
  });

  await expect(getCurrentOrganizationMember()).resolves.toEqual({
    status: "member",
    member: {
      clerkOrgId: "org_current",
      clerkUserId: "user_caller",
      role: "org:member",
      isAdmin: false,
    },
  });
  expect(clerk.getOrganizationMembershipList).toHaveBeenCalledWith({
    organizationId: "org_current",
    userId: ["user_caller"],
    limit: 1,
  });
});

test("looks up an owner's membership and recognizes an organization admin", async () => {
  clerk.getOrganizationMembershipList.mockResolvedValue({
    data: [{
      organization: { id: "org_current" },
      publicUserData: { userId: "user_owner" },
      role: "org:admin",
    }],
  });

  await expect(getOrganizationMembership("org_current", "user_owner")).resolves.toEqual({
    clerkOrgId: "org_current",
    clerkUserId: "user_owner",
    role: "org:admin",
    isAdmin: true,
  });
});

test("reports a caller whose membership no longer exists", async () => {
  clerk.auth.mockResolvedValue({ userId: "user_caller", orgId: "org_current" });
  clerk.getOrganizationMembershipList.mockResolvedValue({ data: [] });
  await expect(getCurrentOrganizationMember()).resolves.toEqual({
    status: "not_member",
  });
  await expect(getOrganizationMembership("org_current", "user_owner")).resolves.toBeNull();
});

test.each([
  [{ organization: { id: "org_other" }, publicUserData: { userId: "user_owner" } }],
  [{ organization: { id: "org_current" }, publicUserData: { userId: "user_other" } }],
  [{ organization: { id: "org_current" }, publicUserData: null }],
])("rejects mismatched or incomplete membership responses", async (membership) => {
  clerk.getOrganizationMembershipList.mockResolvedValue({ data: [membership] });
  await expect(getOrganizationMembership("org_current", "user_owner")).rejects.toThrow(
    "Unexpected Clerk organization membership response",
  );
});

test("propagates Clerk failures rather than treating them as nonmembership", async () => {
  const error = new Error("Clerk unavailable");
  clerk.getOrganizationMembershipList.mockRejectedValue(error);
  await expect(getOrganizationMembership("org_current", "user_owner")).rejects.toBe(error);
});

test("rejects empty Clerk IDs without querying", async () => {
  await expect(getOrganizationMembership("org_current", "  ")).rejects.toThrow(
    "Clerk organization and user IDs are required",
  );
  await expect(getOrganizationMembership("", "user_owner")).rejects.toThrow(
    "Clerk organization and user IDs are required",
  );
  expect(clerk.clerkClient).not.toHaveBeenCalled();
});

test.each([
  ["Ada", "Lovelace", "Ada Lovelace"],
  ["someone@example.test", "", undefined],
  ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "", undefined],
])("only exposes display-safe member names", async (firstName, lastName, expected) => {
  clerk.getOrganizationMembershipList.mockResolvedValue({ data: [{
    organization: { id: "org_current" }, publicUserData: { userId: "user_owner", firstName, lastName }, role: "org:member",
  }] });
  const member = await getOrganizationMembership("org_current", "user_owner");
  expect(member.displayName).toBe(expected);
});
