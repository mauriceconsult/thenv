import { db } from "../db";

export interface ManagerUserResolver {
  resolveManagerUserId(clerkUserId: string): Promise<string | null>;
}

export async function resolveManagerUserId(
  clerkUserId: string,
): Promise<string | null> {
  if (!clerkUserId.trim()) {
    throw new Error("Clerk user ID is required");
  }

  const mapping = await db.clerkManagerUserMapping.findUnique({
    where: { clerkUserId },
    select: { managerUserId: true, needsReview: true },
  });

  return mapping && !mapping.needsReview ? mapping.managerUserId : null;
}
