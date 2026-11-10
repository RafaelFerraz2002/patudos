-- CreateIndex
CREATE INDEX "AlertPhoto_photoId_idx" ON "AlertPhoto"("photoId");

-- CreateIndex
CREATE INDEX "AnimalPhoto_photoId_idx" ON "AnimalPhoto"("photoId");

-- CreateIndex
CREATE INDEX "FoundReportPhoto_photoId_idx" ON "FoundReportPhoto"("photoId");

-- CreateIndex
CREATE INDEX "Organization_logoPhotoId_idx" ON "Organization"("logoPhotoId");

-- CreateIndex
CREATE INDEX "Photo_createdAt_idx" ON "Photo"("createdAt");

-- CreateIndex
CREATE INDEX "PostPhoto_photoId_idx" ON "PostPhoto"("photoId");

-- CreateIndex
CREATE INDEX "Sighting_photoId_idx" ON "Sighting"("photoId");

-- CreateIndex
CREATE INDEX "User_avatarPhotoId_idx" ON "User"("avatarPhotoId");
