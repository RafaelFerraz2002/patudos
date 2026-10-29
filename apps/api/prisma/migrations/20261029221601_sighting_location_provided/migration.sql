-- "Tenho este animal" / QR finds sent without a location store the alert's last-seen point as a
-- placeholder: flag them so the trail and the map never draw them (audit 2026-10-26, LOGIC-08).
-- Only the column: the GiST indexes Prisma cannot model stay as they are.
ALTER TABLE "Sighting" ADD COLUMN "locationProvided" BOOLEAN NOT NULL DEFAULT true;

-- Backfill: HAVE_IT rows whose exact point is the alert's last-seen point were sent without one.
UPDATE "Sighting" s
SET "locationProvided" = false
FROM "LostAlert" a
WHERE a.id = s."alertId"
  AND s.kind = 'HAVE_IT'
  AND s.location IS NOT NULL
  AND a."lastSeenLocation" IS NOT NULL
  AND ST_Equals(s.location::geometry, a."lastSeenLocation"::geometry);
