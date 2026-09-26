-- At most one ACTIVE alert per animal, enforced by the database so concurrent
-- POST /alerts cannot both pass the service pre-check. Prisma cannot model partial
-- indexes, so this index lives only in SQL (see the comment on LostAlert in schema.prisma).
CREATE UNIQUE INDEX "LostAlert_one_active_per_animal" ON "LostAlert"("animalId") WHERE status = 'ACTIVE';
