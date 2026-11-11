import { Prisma } from '../generated/prisma/client.js';

/**
 * Every column that keeps a Photo in use. The single source of truth for "is this photo
 * still linked to something?" (PhotoCleanupService, both the immediate and the daily path).
 * `relation` is the field on the Prisma `Photo` model; photo-links.spec.ts fails when the
 * schema gains a relation that is not listed here. Not links: `owner` (the uploader) and
 * `embedding` (goes with the photo by cascade).
 */
export const PHOTO_LINKS = [
  { relation: 'animalPhotos', table: 'AnimalPhoto', column: 'photoId' },
  { relation: 'postPhotos', table: 'PostPhoto', column: 'photoId' },
  { relation: 'alertPhotos', table: 'AlertPhoto', column: 'photoId' },
  {
    relation: 'foundReportPhotos',
    table: 'FoundReportPhoto',
    column: 'photoId',
  },
  { relation: 'sightings', table: 'Sighting', column: 'photoId' },
  { relation: 'avatarOf', table: 'User', column: 'avatarPhotoId' },
  {
    relation: 'organizationLogos',
    table: 'Organization',
    column: 'logoPhotoId',
  },
] as const satisfies readonly {
  relation: string;
  table: string;
  column: string;
}[];

/**
 * SQL condition "no row links to this photo" for a `"Photo"` row aliased `alias` (a constant
 * in the calling query, never input). Identifiers come from PHOTO_LINKS only.
 */
export function unreferencedSql(alias: string): Prisma.Sql {
  const p = Prisma.raw(alias);
  return Prisma.join(
    PHOTO_LINKS.map(
      ({ table, column }) =>
        Prisma.sql`NOT EXISTS (SELECT 1 FROM ${Prisma.raw(`"${table}"`)} WHERE ${Prisma.raw(`"${column}"`)} = ${p}.id)`,
    ),
    ' AND ',
  );
}
