CREATE TABLE "DarajaTransaction" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "productReference" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "merchantRequestId" TEXT,
    "checkoutRequestId" TEXT,
    "mpesaReceiptNumber" TEXT,
    "resultCode" INTEGER,
    "resultDescription" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DarajaTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DarajaCallbackEvent" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT,
    "checkoutRequestId" TEXT NOT NULL,
    "resultCode" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DarajaCallbackEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DarajaWebhookDelivery" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DarajaWebhookDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DarajaTransaction_reference_key" ON "DarajaTransaction"("reference");
CREATE UNIQUE INDEX "DarajaTransaction_merchantRequestId_key" ON "DarajaTransaction"("merchantRequestId");
CREATE UNIQUE INDEX "DarajaTransaction_checkoutRequestId_key" ON "DarajaTransaction"("checkoutRequestId");
CREATE UNIQUE INDEX "DarajaTransaction_mpesaReceiptNumber_key" ON "DarajaTransaction"("mpesaReceiptNumber");
CREATE UNIQUE INDEX "DarajaTransaction_productCode_productReference_key" ON "DarajaTransaction"("productCode", "productReference");
CREATE INDEX "DarajaTransaction_status_createdAt_idx" ON "DarajaTransaction"("status", "createdAt");

CREATE INDEX "DarajaCallbackEvent_status_nextAttemptAt_idx" ON "DarajaCallbackEvent"("status", "nextAttemptAt");
CREATE INDEX "DarajaCallbackEvent_checkoutRequestId_idx" ON "DarajaCallbackEvent"("checkoutRequestId");

CREATE UNIQUE INDEX "DarajaWebhookDelivery_transactionId_key" ON "DarajaWebhookDelivery"("transactionId");
CREATE INDEX "DarajaWebhookDelivery_status_nextAttemptAt_idx" ON "DarajaWebhookDelivery"("status", "nextAttemptAt");

ALTER TABLE "DarajaCallbackEvent"
    ADD CONSTRAINT "DarajaCallbackEvent_transactionId_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "DarajaTransaction"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DarajaWebhookDelivery"
    ADD CONSTRAINT "DarajaWebhookDelivery_transactionId_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "DarajaTransaction"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
