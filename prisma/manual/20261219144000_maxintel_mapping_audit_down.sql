-- MANUAL ONLY: deletes all mapping audit history.
-- Requires a verified backup first; does not update Prisma migration history.
DROP TABLE "MaxintelMappingAudit";
