import { db } from "../../../../lib/db";
import { getCurrentOrganizationMember, type OrganizationMember } from "../../../../lib/org-billing/clerk";
import { readMaxintelChatBody } from "../../../../lib/maxintel-chat-request";
import { getOwnerBillingSummary } from "../../../../lib/org-billing/owner-summary";

function failure(status: number, code: string, error: string): Response {
  return Response.json({ code, error }, { status, headers: { "Cache-Control": "no-store" } });
}

async function requireMember(): Promise<OrganizationMember | Response> {
  const caller = await getCurrentOrganizationMember();
  if (caller.status === "signed_out") return failure(401, "signed_out", "Authentication required");
  if (caller.status === "no_organization") return failure(403, "no_organization", "Select an organization");
  if (caller.status === "not_member") return failure(403, "not_member", "Organization membership required");
  return caller.member;
}

export async function GET(): Promise<Response> {
  try {
    const caller = await requireMember();
    if (caller instanceof Response) return caller;
    const summary = await getOwnerBillingSummary(caller.clerkOrgId);
    return Response.json(summary, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    console.error("[org-billing/owner] Owner lookup failed");
    return failure(503, "owner_unavailable", "Billing owner is unavailable");
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const caller = await requireMember();
    if (caller instanceof Response) return caller;
    if (!caller.isAdmin) return failure(403, "forbidden", "Organization admin required");
    const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json" || new URL(request.url).search) {
      return failure(400, "invalid_request", "An empty JSON object is required");
    }
    let body: unknown;
    try {
      const raw = await readMaxintelChatBody(request);
      if (raw === null) return failure(400, "invalid_request", "An empty JSON object is required");
      body = JSON.parse(raw);
    } catch {
      return failure(400, "invalid_request", "An empty JSON object is required");
    }
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 0) {
      return failure(400, "invalid_request", "An empty JSON object is required");
    }

    const result = await db.$transaction(async (tx) => {
      const mapping = await tx.clerkManagerUserMapping.findUnique({
        where: { clerkUserId: caller.clerkUserId },
        select: { managerUserId: true, needsReview: true },
      });
      if (!mapping) return { status: "owner_not_found" as const };
      if (mapping.needsReview) return { status: "mapping_needs_review" as const };
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mapping.managerUserId)) {
        throw new Error("Stored Manager user ID is not a UUID");
      }
      const previous = await tx.orgBillingOwner.findUnique({
        where: { clerkOrgId: caller.clerkOrgId },
        select: { billingOwnerClerkUserId: true, billingOwnerManagerUserId: true },
      });
      if (previous?.billingOwnerClerkUserId === caller.clerkUserId && previous.billingOwnerManagerUserId === mapping.managerUserId) {
        return { status: "ok" as const, changed: false };
      }
      await tx.orgBillingOwner.upsert({
        where: { clerkOrgId: caller.clerkOrgId },
        create: { clerkOrgId: caller.clerkOrgId, billingOwnerClerkUserId: caller.clerkUserId, billingOwnerManagerUserId: mapping.managerUserId },
        update: { billingOwnerClerkUserId: caller.clerkUserId, billingOwnerManagerUserId: mapping.managerUserId },
      });
      await tx.orgBillingAudit.create({
        data: { clerkOrgId: caller.clerkOrgId, action: "owner_assigned", actorClerkUserId: caller.clerkUserId, targetClerkUserId: caller.clerkUserId, managerUserId: mapping.managerUserId },
      });
      return { status: "ok" as const, changed: true };
    }, { isolationLevel: "Serializable" });
    if (result.status === "owner_not_found") return failure(409, "owner_not_found", "A Maxintel account link is required");
    if (result.status === "mapping_needs_review") return failure(409, "mapping_needs_review", "The Maxintel account link needs review");
    return Response.json({ ownerClerkUserId: caller.clerkUserId, changed: result.changed }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    console.error("[org-billing/owner] Owner assignment failed");
    return failure(503, "owner_unavailable", "Billing owner is unavailable");
  }
}
