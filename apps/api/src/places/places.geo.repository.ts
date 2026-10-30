import { Injectable } from '@nestjs/common';
import {
  ORG_KIND_TO_PLACE_KIND,
  PLACE_KINDS,
  type PlaceKind,
  type PlaceSource,
  placeKindFamily,
} from '@patudos/shared';
import { type LatLng } from '../common/geo.js';
import { Prisma } from '../generated/prisma/client.js';
import { publicOrgSql } from '../organizations/org-visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type PlaceCursorKey } from './place-cursor.js';

type Db = Prisma.TransactionClient;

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

export interface PlaceNearbyHit extends PlaceCursorKey {
  /** Mapped place kind (an organization's kind goes through ORG_KIND_TO_PLACE_KIND). */
  kind: PlaceKind;
  location: LatLng;
}

/** An OSM place this close to a public organization of the same family is its duplicate. */
export const DUPLICATE_RADIUS_M = 100;
const UPSERT_BATCH = 500;

const pointSql = (p: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}::float8, ${p.lat}::float8), 4326)::geography`;

/** SQL literal of an enum value (constants only — never input). */
function literal(value: string): string {
  if (!/^[A-Z_]+$/.test(value)) throw new Error(`unsafe SQL literal ${value}`);
  return `'${value}'`;
}

/** `CASE <alias>.kind …` from ORG_KIND_TO_PLACE_KIND: the organization's kind as a place kind. */
function orgPlaceKindSql(alias: 'o'): Prisma.Sql {
  const whens = Object.entries(ORG_KIND_TO_PLACE_KIND)
    .map(([org, place]) => `WHEN ${literal(org)} THEN ${literal(place)}`)
    .join(' ');
  return Prisma.raw(`(CASE ${alias}.kind::text ${whens} END)`);
}

/** `CASE <expr> …` from placeKindFamily: 'VET' or 'SHELTER' (shelters and kennels). */
function familySql(expr: 'orgs.kind' | 'p.kind::text'): Prisma.Sql {
  const whens = PLACE_KINDS.map(
    (kind) => `WHEN ${literal(kind)} THEN ${literal(placeKindFamily(kind))}`,
  ).join(' ');
  return Prisma.raw(`(CASE ${expr} ${whens} END)`);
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

/**
 * Geographic SQL for places. `location` is a PostGIS geography column Prisma cannot read or
 * write; parameterised queries only. Places and public organizations are business addresses:
 * exact and public, no fuzz.
 */
@Injectable()
export class PlacesGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  upsertOsm(tx: Db, rows: OsmPlaceRow[], importedAt: Date): Promise<void> {
    return upsertOsmPlaces(tx, rows, importedAt);
  }

  deleteMissing(
    tx: Db,
    keep: { osmType: OsmPlaceRow['osmType']; osmId: bigint }[],
  ): Promise<number> {
    return deleteMissingOsmPlaces(tx, keep);
  }

  /**
   * OSM places and public organizations (only `publicOrgSql`, minus users hidden for the
   * viewer) within `radiusKm` of `point`, in one query: nearest first, keyset on
   * (distance ASC, source ASC, id ASC). An OSM place within DUPLICATE_RADIUS_M of one of those
   * organizations of the same family is left out (the organization has the badge and profile).
   * `kind` filters on the mapped kind. Returns `take` rows.
   */
  async nearby(params: {
    point: LatLng;
    radiusKm: number;
    kind: PlaceKind | null;
    hiddenUserIds: string[];
    cursor: PlaceCursorKey | null;
    take: number;
  }): Promise<PlaceNearbyHit[]> {
    const { point, radiusKm, kind, hiddenUserIds, cursor, take } = params;
    const radiusM = radiusKm * 1000;
    const kindSql = kind
      ? Prisma.sql`AND h.kind = ${kind}::text`
      : Prisma.empty;
    const cursorSql = cursor
      ? Prisma.sql`AND (d."distanceM", d.source, d.id) > (${cursor.distanceM}::float8, ${cursor.source}::text, ${cursor.id}::uuid)`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      {
        source: PlaceSource;
        id: string;
        kind: PlaceKind;
        distanceM: number;
        lat: number;
        lng: number;
      }[]
    >`
      WITH q AS (SELECT ${pointSql(point)} AS geog),
      orgs AS (
        SELECT o.id, ${orgPlaceKindSql('o')} AS kind, o.location
        FROM "Organization" o
        WHERE ${publicOrgSql('o')}
          AND o.location IS NOT NULL
          AND o."userId"::text <> ALL(${hiddenUserIds}::text[])
      ),
      hits AS (
        SELECT 'ORG'::text AS source, orgs.id, orgs.kind, orgs.location
        FROM orgs, q
        WHERE ST_DWithin(orgs.location, q.geog, ${radiusM}::float8)
        UNION ALL
        SELECT 'OSM'::text AS source, p.id, p.kind::text AS kind, p.location
        FROM "Place" p, q
        WHERE ST_DWithin(p.location, q.geog, ${radiusM}::float8)
          AND NOT EXISTS (
            SELECT 1 FROM orgs
            WHERE ${familySql('orgs.kind')} = ${familySql('p.kind::text')}
              AND ST_DWithin(orgs.location, p.location, ${DUPLICATE_RADIUS_M}::float8)
          )
      ),
      d AS (
        SELECT h.source, h.id, h.kind,
          ST_Distance(h.location, q.geog) AS "distanceM",
          ST_Y(h.location::geometry) AS lat, ST_X(h.location::geometry) AS lng
        FROM hits h, q
        WHERE TRUE ${kindSql}
      )
      SELECT d.source, d.id, d.kind, d."distanceM", d.lat, d.lng FROM d
      WHERE TRUE ${cursorSql}
      ORDER BY d."distanceM" ASC, d.source ASC, d.id ASC
      LIMIT ${take}`;
    return rows.map((r) => ({
      source: r.source,
      id: r.id,
      kind: r.kind,
      distanceM: Number(r.distanceM),
      location: { lat: Number(r.lat), lng: Number(r.lng) },
    }));
  }
}
