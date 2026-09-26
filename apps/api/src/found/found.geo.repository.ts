import { Injectable } from '@nestjs/common';
import { type LatLng } from '../common/geo.js';
import { type CursorKey } from '../common/pagination/cursor.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Db = Prisma.TransactionClient;

/** Both stored points of a found report (geography columns, read with SQL). */
export interface FoundPoints {
  exact: LatLng;
  public: LatLng;
}

export interface FoundNearbyHit extends CursorKey {
  /** Metres from the query point to the public (fuzzed) point. */
  distanceM: number;
}

const pointSql = (p: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}::float8, ${p.lat}::float8), 4326)::geography`;

/**
 * Geographic SQL for found reports. `location` (exact) and `publicLocation` (fuzzed) are
 * PostGIS geography columns Prisma cannot read or write; parameterised queries only.
 * The matching candidate queries live in matching/matching.geo.repository.ts.
 */
@Injectable()
export class FoundGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async setLocations(
    tx: Db,
    id: string,
    exact: LatLng,
    fuzzed: LatLng,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE "FoundReport"
      SET location = ${pointSql(exact)}, "publicLocation" = ${pointSql(fuzzed)}
      WHERE id = ${id}::uuid`;
  }

  async readLocations(ids: string[]): Promise<Map<string, FoundPoints>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; lat: number; lng: number; plat: number; plng: number }[]
    >`
      SELECT id,
             ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
             ST_Y("publicLocation"::geometry) AS plat, ST_X("publicLocation"::geometry) AS plng
      FROM "FoundReport"
      WHERE id::text = ANY(${ids}::text[])
        AND location IS NOT NULL AND "publicLocation" IS NOT NULL`;
    return new Map(
      rows.map((r) => [
        r.id,
        {
          exact: { lat: Number(r.lat), lng: Number(r.lng) },
          public: { lat: Number(r.plat), lng: Number(r.plng) },
        },
      ]),
    );
  }

  /**
   * OPEN reports whose public point is within `radiusKm` of `point` and whose reporter is
   * not in `hiddenUserIds`, newest first with keyset on (createdAt, id). Returns `take` rows.
   */
  async nearby(params: {
    point: LatLng;
    radiusKm: number;
    hiddenUserIds: string[];
    cursor: CursorKey | null;
    take: number;
  }): Promise<FoundNearbyHit[]> {
    const { point, radiusKm, hiddenUserIds, cursor, take } = params;
    const cursorSql = cursor
      ? Prisma.sql`AND (f."createdAt", f.id) < (
          (${cursor.createdAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),
          ${cursor.id}::uuid)`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { id: string; createdAt: Date; distanceM: number }[]
    >`
      WITH q AS (SELECT ${pointSql(point)} AS geog)
      SELECT f.id, f."createdAt", ST_Distance(f."publicLocation", q.geog) AS "distanceM"
      FROM "FoundReport" f, q
      WHERE f.status = 'OPEN'
        AND f."publicLocation" IS NOT NULL
        AND f."reporterId"::text <> ALL(${hiddenUserIds}::text[])
        AND ST_DWithin(f."publicLocation", q.geog, ${radiusKm * 1000}::float8)
        ${cursorSql}
      ORDER BY f."createdAt" DESC, f.id DESC
      LIMIT ${take}`;
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      distanceM: Number(r.distanceM),
    }));
  }
}
