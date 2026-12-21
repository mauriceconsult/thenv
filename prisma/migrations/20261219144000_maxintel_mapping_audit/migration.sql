BEGIN;

-- Hand-written additive migration; not applied or database-validated.
CREATE TABLE "MaxintelMappingAudit" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "clerkUserId" TEXT,
    "managerUserId" TEXT,
    "source" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "webhookEventId" TEXT,

    CONSTRAINT "MaxintelMappingAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MaxintelMappingAudit_clerkUserId_idx" ON "MaxintelMappingAudit"("clerkUserId");
CREATE INDEX "MaxintelMappingAudit_managerUserId_idx" ON "MaxintelMappingAudit"("managerUserId");
CREATE INDEX "MaxintelMappingAudit_batchId_idx" ON "MaxintelMappingAudit"("batchId");

COMMIT;
