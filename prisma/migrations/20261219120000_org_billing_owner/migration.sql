BEGIN;

-- CreateTable
CREATE TABLE "OrgBillingOwner" (
    "id" TEXT NOT NULL,
    "clerkOrgId" TEXT NOT NULL,
    "billingOwnerClerkUserId" TEXT,
    "billingOwnerManagerUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgBillingOwner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClerkManagerUserMapping" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "managerUserId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClerkManagerUserMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgBillingAudit" (
    "id" TEXT NOT NULL,
    "clerkOrgId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorClerkUserId" TEXT,
    "targetClerkUserId" TEXT,
    "managerUserId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgBillingAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClerkWebhookEvent" (
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClerkWebhookEvent_pkey" PRIMARY KEY ("eventId")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgBillingOwner_clerkOrgId_key" ON "OrgBillingOwner"("clerkOrgId");

-- CreateIndex
CREATE INDEX "OrgBillingOwner_billingOwnerClerkUserId_idx" ON "OrgBillingOwner"("billingOwnerClerkUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ClerkManagerUserMapping_clerkUserId_key" ON "ClerkManagerUserMapping"("clerkUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ClerkManagerUserMapping_managerUserId_key" ON "ClerkManagerUserMapping"("managerUserId");

-- CreateIndex
CREATE INDEX "OrgBillingAudit_clerkOrgId_createdAt_idx" ON "OrgBillingAudit"("clerkOrgId", "createdAt");

COMMIT;
