-- MANUAL ONLY: deletes owner, mapping, billing audit, and webhook-event data.
-- Requires a verified backup first; does not update Prisma migration history.
BEGIN;
DROP TABLE "ClerkWebhookEvent";
DROP TABLE "OrgBillingAudit";
DROP TABLE "ClerkManagerUserMapping";
DROP TABLE "OrgBillingOwner";
COMMIT;
