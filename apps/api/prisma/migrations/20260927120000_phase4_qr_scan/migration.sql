-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'QR_SCAN';

-- CreateTable
CREATE TABLE "QrScan" (
    "id" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "scannerId" UUID,
    "location" geography(Point,4326),
    "message" TEXT,
    "contactPhone" TEXT,
    "ipHash" TEXT,
    "sightingId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QrScan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QrScan_animalId_createdAt_id_idx" ON "QrScan"("animalId", "createdAt" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "QrScan" ADD CONSTRAINT "QrScan_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrScan" ADD CONSTRAINT "QrScan_scannerId_fkey" FOREIGN KEY ("scannerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Spatial index (Prisma cannot express GiST on Unsupported columns)
CREATE INDEX "QrScan_location_idx" ON "QrScan" USING GIST ("location");
