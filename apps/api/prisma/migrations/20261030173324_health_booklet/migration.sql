-- CreateEnum
CREATE TYPE "HealthEntryType" AS ENUM ('VACCINE', 'DEWORMING_INTERNAL', 'DEWORMING_EXTERNAL', 'VET_VISIT', 'MEDICATION', 'WEIGHT');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'HEALTH_REMINDER';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "healthReminders" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "HealthEntry" (
    "id" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "type" "HealthEntryType" NOT NULL,
    "date" DATE NOT NULL,
    "title" TEXT,
    "seriesKey" TEXT NOT NULL DEFAULT '',
    "weightKg" DECIMAL(5,2),
    "notes" TEXT,
    "nextDueAt" DATE,
    "earlyRemindedFor" DATE,
    "dueRemindedFor" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthReminderLog" (
    "id" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "notificationId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HealthEntry_animalId_date_id_idx" ON "HealthEntry"("animalId", "date" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "HealthEntry_animalId_type_seriesKey_idx" ON "HealthEntry"("animalId", "type", "seriesKey");

-- CreateIndex
CREATE INDEX "HealthEntry_nextDueAt_idx" ON "HealthEntry"("nextDueAt");

-- CreateIndex
CREATE INDEX "HealthReminderLog_day_idx" ON "HealthReminderLog"("day");

-- CreateIndex
CREATE UNIQUE INDEX "HealthReminderLog_animalId_day_key" ON "HealthReminderLog"("animalId", "day");

-- AddForeignKey
ALTER TABLE "HealthEntry" ADD CONSTRAINT "HealthEntry_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthReminderLog" ADD CONSTRAINT "HealthReminderLog_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma cannot model CHECKs; listed in scripts/check-migration-drift.sh if the
-- diff ever prints them). Mirrors healthEntryIssues in packages/shared: a safety net.
ALTER TABLE "HealthEntry" ADD CONSTRAINT "HealthEntry_type_fields" CHECK (
  (type = 'WEIGHT' AND "weightKg" IS NOT NULL AND title IS NULL AND "nextDueAt" IS NULL)
  OR (type <> 'WEIGHT' AND "weightKg" IS NULL AND title IS NOT NULL));
ALTER TABLE "HealthEntry" ADD CONSTRAINT "HealthEntry_next_after_date"
  CHECK ("nextDueAt" IS NULL OR "nextDueAt" > date);
