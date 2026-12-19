import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "../../../../lib/db";

const deletedUserSchema = z.object({ id: z.string().min(1) });
const updatedUserSchema = z.object({
  id: z.string().min(1),
  primary_email_address_id: z.string().nullable(),
  email_addresses: z.array(z.object({ id: z.string(), email_address: z.string().min(1) })),
});
const deletedMembershipSchema = z.object({
  organization: z.object({ id: z.string().min(1) }),
  public_user_data: z.object({ user_id: z.string().min(1) }),
});

type Operation =
  | { kind: "delete"; userId: string }
  | { kind: "update"; userId: string; email: string | null }
  | { kind: "remove_membership"; userId: string; orgId: string }
  | { kind: "ignore" };

async function clearOwners(
  tx: Prisma.TransactionClient,
  where: Prisma.OrgBillingOwnerWhereInput,
  userId: string,
  reason: string,
): Promise<void> {
  const owners = await tx.orgBillingOwner.findMany({
    where,
    select: { clerkOrgId: true, billingOwnerManagerUserId: true },
  });
  if (!owners.length) return;
  await tx.orgBillingOwner.updateMany({
    where,
    data: { billingOwnerClerkUserId: null, billingOwnerManagerUserId: null },
  });
  await tx.orgBillingAudit.createMany({
    data: owners.map((owner) => ({
      clerkOrgId: owner.clerkOrgId,
      action: "owner_removed",
      targetClerkUserId: userId,
      managerUserId: owner.billingOwnerManagerUserId,
      reason,
    })),
  });
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET?.trim()) {
    console.error("[clerk-webhook] Signing secret is not configured");
    return Response.json({ error: "Webhook unavailable" }, { status: 503 });
  }

  let event: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    event = await verifyWebhook(request);
  } catch {
    console.error("[clerk-webhook] Signature verification failed");
    return Response.json({ error: "Invalid webhook signature" }, { status: 400 });
  }
  const eventId = request.headers.get("svix-id")?.trim();
  if (!eventId) return Response.json({ error: "Missing webhook event ID" }, { status: 400 });

  let operation: Operation = { kind: "ignore" };
  if (event.type === "user.deleted") {
    const parsed = deletedUserSchema.safeParse(event.data);
    if (!parsed.success) return Response.json({ error: "Invalid webhook data" }, { status: 400 });
    operation = { kind: "delete", userId: parsed.data.id };
  } else if (event.type === "user.updated") {
    const parsed = updatedUserSchema.safeParse(event.data);
    if (!parsed.success) return Response.json({ error: "Invalid webhook data" }, { status: 400 });
    const email = parsed.data.email_addresses.find((item) => item.id === parsed.data.primary_email_address_id);
    operation = { kind: "update", userId: parsed.data.id, email: email?.email_address ?? null };
  } else if (event.type === "organizationMembership.deleted") {
    const parsed = deletedMembershipSchema.safeParse(event.data);
    if (!parsed.success) return Response.json({ error: "Invalid webhook data" }, { status: 400 });
    operation = { kind: "remove_membership", userId: parsed.data.public_user_data.user_id, orgId: parsed.data.organization.id };
  }

  try {
    const duplicate = await db.$transaction(async (tx) => {
      const claimed = await tx.clerkWebhookEvent.createMany({
        data: [{ eventId, eventType: event.type }],
        skipDuplicates: true,
      });
      if (claimed.count === 0) return true;
      if (operation.kind === "delete") {
        await tx.clerkManagerUserMapping.deleteMany({ where: { clerkUserId: operation.userId } });
        await clearOwners(tx, { billingOwnerClerkUserId: operation.userId }, operation.userId, "user_deleted");
      } else if (operation.kind === "update") {
        await tx.clerkManagerUserMapping.updateMany({
          where: {
            clerkUserId: operation.userId,
            ...(operation.email === null ? {} : { email: { not: operation.email } }),
          },
          data: { needsReview: true },
        });
      } else if (operation.kind === "remove_membership") {
        await clearOwners(tx, { clerkOrgId: operation.orgId, billingOwnerClerkUserId: operation.userId }, operation.userId, "membership_deleted");
      }
      return false;
    }, { isolationLevel: "Serializable" });
    return Response.json({ received: true, duplicate }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("[clerk-webhook] Event processing failed");
    return Response.json({ error: "Webhook processing unavailable" }, { status: 503 });
  }
}
