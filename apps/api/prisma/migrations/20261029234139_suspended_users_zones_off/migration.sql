-- Accounts suspended before decision 54 kept their alert zone and devices: switch the zones
-- off and drop the devices, as suspending does now (moderation/reports.service.ts).
UPDATE "AlertZone" SET "enabled" = false
WHERE "enabled"
  AND "userId" IN (SELECT "id" FROM "User" WHERE "status" = 'SUSPENDED');

DELETE FROM "Device"
WHERE "userId" IN (SELECT "id" FROM "User" WHERE "status" = 'SUSPENDED');
