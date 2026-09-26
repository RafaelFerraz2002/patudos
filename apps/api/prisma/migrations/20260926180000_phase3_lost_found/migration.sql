-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('ACTIVE', 'FOUND', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FoundReportStatus" AS ENUM ('OPEN', 'REUNITED', 'CLOSED');

-- CreateEnum
CREATE TYPE "Custody" AS ENUM ('WITH_ME', 'SEEN_ON_STREET');

-- CreateEnum
CREATE TYPE "SightingKind" AS ENUM ('SEEN', 'HAVE_IT');

-- CreateEnum
CREATE TYPE "ConversationContext" AS ENUM ('ALERT', 'FOUND_REPORT', 'QR_SCAN');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('ALERT_NEARBY', 'FOUND_NEARBY', 'SIGHTING', 'HAVE_IT', 'MATCH', 'MESSAGE');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('android', 'ios');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ReportTargetType" ADD VALUE 'ALERT';
ALTER TYPE "ReportTargetType" ADD VALUE 'SIGHTING';
ALTER TYPE "ReportTargetType" ADD VALUE 'FOUND_REPORT';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "alertId" UUID;

-- CreateTable
CREATE TABLE "LostAlert" (
    "id" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "publicSlug" TEXT NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenLocation" geography(Point,4326),
    "description" TEXT,
    "rewardCents" INTEGER,
    "snapshot" JSONB NOT NULL,
    "clientRequestId" UUID,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LostAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertPhoto" (
    "alertId" UUID NOT NULL,
    "photoId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "AlertPhoto_pkey" PRIMARY KEY ("alertId","photoId")
);

-- CreateTable
CREATE TABLE "Sighting" (
    "id" UUID NOT NULL,
    "alertId" UUID NOT NULL,
    "reporterId" UUID,
    "kind" "SightingKind" NOT NULL DEFAULT 'SEEN',
    "seenAt" TIMESTAMP(3) NOT NULL,
    "location" geography(Point,4326),
    "publicLocation" geography(Point,4326),
    "note" TEXT,
    "photoId" UUID,
    "contactPhone" TEXT,
    "ipHash" TEXT,
    "clientRequestId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sighting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoundReport" (
    "id" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "status" "FoundReportStatus" NOT NULL DEFAULT 'OPEN',
    "species" "Species" NOT NULL,
    "size" "AnimalSize" NOT NULL,
    "colors" "Color"[],
    "sex" "Sex" NOT NULL,
    "custody" "Custody" NOT NULL,
    "note" TEXT,
    "location" geography(Point,4326),
    "publicLocation" geography(Point,4326),
    "foundAt" TIMESTAMP(3) NOT NULL,
    "clientRequestId" UUID,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoundReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoundReportPhoto" (
    "foundReportId" UUID NOT NULL,
    "photoId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "FoundReportPhoto_pkey" PRIMARY KEY ("foundReportId","photoId")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" UUID NOT NULL,
    "alertId" UUID NOT NULL,
    "foundReportId" UUID NOT NULL,
    "strategy" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "reasons" JSONB NOT NULL,
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "otherUserId" UUID,
    "contextType" "ConversationContext" NOT NULL,
    "contextId" UUID NOT NULL,
    "ownerSharesPhone" BOOLEAN NOT NULL DEFAULT false,
    "ownerSharesEmail" BOOLEAN NOT NULL DEFAULT false,
    "otherSharesPhone" BOOLEAN NOT NULL DEFAULT false,
    "otherSharesEmail" BOOLEAN NOT NULL DEFAULT false,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderId" UUID,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertZone" (
    "userId" UUID NOT NULL,
    "location" geography(Point,4326),
    "radiusM" INTEGER NOT NULL DEFAULT 5000,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AlertZone_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "expoPushToken" TEXT NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "payload" JSONB NOT NULL,
    "readAt" TIMESTAMP(3),
    "pushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LostAlert_publicSlug_key" ON "LostAlert"("publicSlug");

-- CreateIndex
CREATE INDEX "LostAlert_status_createdAt_id_idx" ON "LostAlert"("status", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "LostAlert_ownerId_createdAt_idx" ON "LostAlert"("ownerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LostAlert_animalId_idx" ON "LostAlert"("animalId");

-- CreateIndex
CREATE UNIQUE INDEX "LostAlert_ownerId_clientRequestId_key" ON "LostAlert"("ownerId", "clientRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "AlertPhoto_alertId_position_key" ON "AlertPhoto"("alertId", "position");

-- CreateIndex
CREATE INDEX "Sighting_alertId_createdAt_id_idx" ON "Sighting"("alertId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Sighting_reporterId_clientRequestId_key" ON "Sighting"("reporterId", "clientRequestId");

-- CreateIndex
CREATE INDEX "FoundReport_status_species_idx" ON "FoundReport"("status", "species");

-- CreateIndex
CREATE INDEX "FoundReport_status_createdAt_id_idx" ON "FoundReport"("status", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "FoundReport_reporterId_createdAt_idx" ON "FoundReport"("reporterId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FoundReport_reporterId_clientRequestId_key" ON "FoundReport"("reporterId", "clientRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "FoundReportPhoto_foundReportId_position_key" ON "FoundReportPhoto"("foundReportId", "position");

-- CreateIndex
CREATE INDEX "Match_foundReportId_idx" ON "Match"("foundReportId");

-- CreateIndex
CREATE INDEX "Match_alertId_createdAt_id_idx" ON "Match"("alertId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Match_alertId_foundReportId_strategy_key" ON "Match"("alertId", "foundReportId", "strategy");

-- CreateIndex
CREATE INDEX "Conversation_ownerId_lastMessageAt_idx" ON "Conversation"("ownerId", "lastMessageAt" DESC);

-- CreateIndex
CREATE INDEX "Conversation_otherUserId_lastMessageAt_idx" ON "Conversation"("otherUserId", "lastMessageAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_contextType_contextId_otherUserId_key" ON "Conversation"("contextType", "contextId", "otherUserId");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_id_idx" ON "Message"("conversationId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Device_expoPushToken_key" ON "Device"("expoPushToken");

-- CreateIndex
CREATE INDEX "Device_userId_idx" ON "Device"("userId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_id_idx" ON "Notification"("userId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Notification_userId_type_createdAt_idx" ON "Notification"("userId", "type", "createdAt");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "LostAlert"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LostAlert" ADD CONSTRAINT "LostAlert_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LostAlert" ADD CONSTRAINT "LostAlert_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertPhoto" ADD CONSTRAINT "AlertPhoto_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "LostAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertPhoto" ADD CONSTRAINT "AlertPhoto_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sighting" ADD CONSTRAINT "Sighting_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "LostAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sighting" ADD CONSTRAINT "Sighting_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sighting" ADD CONSTRAINT "Sighting_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoundReport" ADD CONSTRAINT "FoundReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoundReportPhoto" ADD CONSTRAINT "FoundReportPhoto_foundReportId_fkey" FOREIGN KEY ("foundReportId") REFERENCES "FoundReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoundReportPhoto" ADD CONSTRAINT "FoundReportPhoto_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "LostAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_foundReportId_fkey" FOREIGN KEY ("foundReportId") REFERENCES "FoundReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_otherUserId_fkey" FOREIGN KEY ("otherUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertZone" ADD CONSTRAINT "AlertZone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Spatial indexes (Prisma cannot express GiST on Unsupported columns)
CREATE INDEX "LostAlert_lastSeenLocation_idx" ON "LostAlert" USING GIST ("lastSeenLocation");
CREATE INDEX "Sighting_publicLocation_idx" ON "Sighting" USING GIST ("publicLocation");
CREATE INDEX "Sighting_location_idx" ON "Sighting" USING GIST ("location");
CREATE INDEX "FoundReport_location_idx" ON "FoundReport" USING GIST ("location");
CREATE INDEX "FoundReport_publicLocation_idx" ON "FoundReport" USING GIST ("publicLocation");
CREATE INDEX "AlertZone_location_idx" ON "AlertZone" USING GIST ("location");
