import { redirect } from "next/navigation";
import { getCurrentOrganizationMember } from "@/lib/org-billing/clerk";
import { getOwnerBillingSummary } from "@/lib/org-billing/owner-summary";
import { getMaxintelActionUrls } from "@/lib/maxintel-action-urls";
import { OwnerTransferForm } from "@/components/org-billing/owner-transfer-form";

export default async function OrganizationBillingPage() {
  const caller = await getCurrentOrganizationMember();
  if (caller.status === "signed_out") redirect("/sign-in?redirect_url=%2Forg%2Fbilling");
  if (caller.status === "no_organization") return <main className="p-8"><h1>Organization billing</h1><p>Select an organization to view billing.</p></main>;
  if (caller.status === "not_member") return <main className="p-8"><h1>Organization billing</h1><p>Organization membership is required.</p></main>;

  const summary = await getOwnerBillingSummary(caller.member.clerkOrgId);
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Organization billing</h1>
      <p>Billing owner: {summary.ownerName ?? "No current owner"}</p>
      <p>Owner is a current member: {summary.ownerIsMember ? "Yes" : "No"}</p>
      <p>Chat setup: {summary.chatSetUp ? "Ready" : "Not ready"}</p>
      <p className="text-sm text-slate-600">Subscription and credit are checked when a chat request is sent.</p>
      {caller.member.isAdmin && <OwnerTransferForm accountLink={getMaxintelActionUrls().identityLink} />}
    </div>
  );
}
