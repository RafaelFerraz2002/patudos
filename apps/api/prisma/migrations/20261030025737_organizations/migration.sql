-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('PERSONAL', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "OrganizationKind" AS ENUM ('SHELTER', 'ASSOCIATION', 'VET', 'MUNICIPAL_KENNEL');

-- CreateEnum
CREATE TYPE "OrganizationVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- AlterEnum (not used in this migration, so it can share its transaction)
ALTER TYPE "NotificationType" ADD VALUE 'ORG_VERIFICATION';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "accountType" "AccountType" NOT NULL DEFAULT 'PERSONAL';

-- CreateTable
CREATE TABLE "Organization" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "OrganizationKind" NOT NULL,
    "name" TEXT NOT NULL,
    "publicSlug" TEXT NOT NULL,
    "description" TEXT,
    "addressText" TEXT NOT NULL,
    "location" geography(Point,4326),
    "phone" TEXT NOT NULL,
    "website" TEXT,
    "contactEmail" TEXT,
    "openingHours" TEXT,
    "logoPhotoId" UUID,
    "nif" TEXT,
    "verificationStatus" "OrganizationVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organization_userId_key" ON "Organization"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_publicSlug_key" ON "Organization"("publicSlug");

-- CreateIndex
CREATE INDEX "Organization_verificationStatus_createdAt_id_idx" ON "Organization"("verificationStatus", "createdAt" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_logoPhotoId_fkey" FOREIGN KEY ("logoPhotoId") REFERENCES "Photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The organization's exact, public point (hand-written: Prisma cannot model GiST indexes).
CREATE INDEX "Organization_location_gist" ON "Organization" USING GIST (location);
