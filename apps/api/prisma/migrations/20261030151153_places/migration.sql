-- CreateEnum
CREATE TYPE "PlaceKind" AS ENUM ('VET', 'SHELTER', 'KENNEL');

-- CreateEnum
CREATE TYPE "OsmElementType" AS ENUM ('NODE', 'WAY', 'RELATION');

-- CreateTable
CREATE TABLE "Place" (
    "id" UUID NOT NULL,
    "osmType" "OsmElementType" NOT NULL,
    "osmId" BIGINT NOT NULL,
    "kind" "PlaceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "addressText" TEXT,
    "location" geography(Point,4326) NOT NULL,
    "phone" TEXT,
    "website" TEXT,
    "openingHours" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Place_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Place_kind_idx" ON "Place"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "Place_osmType_osmId_key" ON "Place"("osmType", "osmId");


-- The place's exact, public point (hand-written: Prisma cannot model GiST indexes).
CREATE INDEX "Place_location_gist" ON "Place" USING GIST (location);
