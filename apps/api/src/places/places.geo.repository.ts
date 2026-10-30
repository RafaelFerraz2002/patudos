import { Injectable } from '@nestjs/common';
import {
  ORG_KIND_TO_PLACE_KIND,
  ORG_KINDS_HIDING_OSM,
  type PlaceKind,
  type PlaceSource,
} from '@patudos/shared';
import { type LatLng } from '../common/geo.js';
import { Prisma } from '../generated/prisma/client.js';
import { publicOrgSql } from '../organizations/org-visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type PlaceCursorKey } from './place-cursor.js';
import {
  deleteMissingOsmPlaces,
  type OsmPlaceRow,
  upsertOsmPlaces,
} from './place-writes.js';

type Db = Prisma.TransactionClient;

export interface PlaceNearbyHit extends PlaceCursorKey {
  /** Mapped place kind (an organization's kind goes through ORG_KIND_TO_PLACE_KIND). */
  kind: PlaceKind;
  location: LatLng;
}

/** An OSM place this close to a public organization that stands for it (ORG_KINDS_HIDING_OSM) is its duplicate. */
export const DUPLICATE_RADIUS_M = 100;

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

/** True when `orgs.kind` stands for `p.kind` (ORG_KINDS_HIDING_OSM), as SQL over constants. */
function orgHidesOsmSql(): Prisma.Sql {
  const pairs = Object.entries(ORG_KINDS_HIDING_OSM).flatMap(([osm, orgs]) =>
    orgs.map(
      (org) =>
        `(p.kind::text = ${literal(osm)} AND orgs.kind = ${literal(org)})`,
    ),
  );
  return Prisma.raw(`(${pairs.join(' OR ')})`);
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
   * organizations that stands for it (ORG_KINDS_HIDING_OSM) is left out (the organization has
   * the badge and profile). `kind` filters on the mapped kind. Only organizations that are
   * listed themselves (inside the radius and the kind filter) can hide an OSM place, so a row
   * never disappears with nothing in its place. Returns `take` rows.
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
    const orgKindSql = kind
      ? Prisma.sql`AND ${orgPlaceKindSql('o')} = ${kind}::text`
      : Prisma.empty;
    const placeKindSql = kind
      ? Prisma.sql`AND p.kind::text = ${kind}::text`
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
        FROM "Organization" o, q
        WHERE ${publicOrgSql('o')}
          AND o.location IS NOT NULL
          AND o."userId"::text <> ALL(${hiddenUserIds}::text[])
          AND ST_DWithin(o.location, q.geog, ${radiusM}::float8)
          ${orgKindSql}
      ),
      hits AS (
        SELECT 'ORG'::text AS source, orgs.id, orgs.kind, orgs.location
        FROM orgs
        UNION ALL
        SELECT 'OSM'::text AS source, p.id, p.kind::text AS kind, p.location
        FROM "Place" p, q
        WHERE ST_DWithin(p.location, q.geog, ${radiusM}::float8)
          ${placeKindSql}
          AND NOT EXISTS (
            SELECT 1 FROM orgs
            WHERE ${orgHidesOsmSql()}
              AND ST_DWithin(orgs.location, p.location, ${DUPLICATE_RADIUS_M}::float8)
          )
      ),
      d AS (
        SELECT h.source, h.id, h.kind,
          ST_Distance(h.location, q.geog) AS "distanceM",
          ST_Y(h.location::geometry) AS lat, ST_X(h.location::geometry) AS lng
        FROM hits h, q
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
