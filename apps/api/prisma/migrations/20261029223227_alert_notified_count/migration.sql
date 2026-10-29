-- How many people the alert reached when it went out (audit 2026-10-26, PROD-04): set by the
-- proximity fan-out after the response; null until then and for alerts created before this.
-- Only the column: the GiST indexes Prisma cannot model stay as they are.
ALTER TABLE "LostAlert" ADD COLUMN "notifiedCount" INTEGER;
