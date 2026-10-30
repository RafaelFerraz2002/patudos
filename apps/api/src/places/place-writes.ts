import { type PlaceKind } from '@patudos/shared';
import { type LatLng } from '../common/geo.js';
import { Prisma } from '../generated/prisma/client.js';

/**
 * Writes of imported places, shared by the OSM import script (no Nest) and the seed (through
 * PlacesGeoRepository). `location` is a PostGIS column Prisma cannot write: parameterised SQL.
 */
type Db = Prisma.TransactionClient;

const UPSERT_BATCH = 500;

/** A WGS84 point as a PostGIS geography, parameterised (the one copy for the places module). */
export const pointSql = (p: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}::float8, ${p.lat}::float8), 4326)::geography`;

/** One OpenStreetMap place as the import (and the seed) writes it. */
export interface OsmPlaceRow {
  osmType: 'NODE' | 'WAY' | 'RELATION';
  /** Negative only in the seed (fictional places). */
  osmId: bigint;
  kind: PlaceKind;
  name: string;
  addressText: string | null;
  location: LatLng;
  phone: string | null;
  website: string | null;
  openingHours: string | null;
}

/**
 * `INSERT … ON CONFLICT ("osmType", "osmId") DO UPDATE` in batches: a re-import keeps each
 * place's id. Free function so the import script can use it without Nest.
 */
export async function upsertOsmPlaces(
  tx: Db,
  rows: OsmPlaceRow[],
  importedAt: Date,
): Promise<void> {
  for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
    const values = rows.slice(i, i + UPSERT_BATCH).map(
      (r) =>
        Prisma.sql`(gen_random_uuid(), ${r.osmType}::"OsmElementType", ${r.osmId.toString()}::bigint,
            ${r.kind}::"PlaceKind", ${r.name}, ${r.addressText}, ${pointSql(r.location)},
            ${r.phone}, ${r.website}, ${r.openingHours}, ${importedAt}::timestamp(3), now(), now())`,
    );
    await tx.$executeRaw`
      INSERT INTO "Place" (id, "osmType", "osmId", kind, name, "addressText", location,
        phone, website, "openingHours", "importedAt", "createdAt", "updatedAt")
      VALUES ${Prisma.join(values)}
      ON CONFLICT ("osmType", "osmId") DO UPDATE SET
        kind = EXCLUDED.kind,
        name = EXCLUDED.name,
        "addressText" = EXCLUDED."addressText",
        location = EXCLUDED.location,
        phone = EXCLUDED.phone,
        website = EXCLUDED.website,
        "openingHours" = EXCLUDED."openingHours",
        "importedAt" = EXCLUDED."importedAt",
        "updatedAt" = now()`;
  }
}

/**
 * Deletes the imported places (positive `osmId` only — the seed's negative ids stay) that are
 * not in `keep`: gone from OpenStreetMap, or excluded on request. Returns how many went.
 */
export async function deleteMissingOsmPlaces(
  tx: Db,
  keep: { osmType: OsmPlaceRow['osmType']; osmId: bigint }[],
): Promise<number> {
  return tx.$executeRaw`
    DELETE FROM "Place" p
    WHERE p."osmId" > 0
      AND NOT EXISTS (
        SELECT 1 FROM unnest(${keep.map((k) => k.osmType)}::text[], ${keep.map((k) => k.osmId.toString())}::text[]) AS k(t, i)
        WHERE k.t = p."osmType"::text AND k.i::bigint = p."osmId"
      )`;
}
