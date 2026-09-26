import { Injectable } from '@nestjs/common';
import { type LatLng } from '../common/geo.js';
import { type CursorKey } from '../common/pagination/cursor.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type SightingPoints } from './sighting.mapper.js';

type Db = Prisma.TransactionClient;

export interface AlertNearbyHit extends CursorKey {
  /** Metres from the query point to the last-seen point. */
  distanceM: number;
}

const pointSql = (p: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}::float8, ${p.lat}::float8), 4326)::geography`;

/**
 * Geographic SQL for alerts and sightings. `LostAlert.lastSeenLocation`,
 * `Sighting.location` and `Sighting.publicLocation` are PostGIS geography columns Prisma
 * cannot read or write, so every access goes through here (parameterised only).
 */
@Injectable()
export class AlertsGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async setLastSeen(tx: Db, id: string, point: LatLng): Promise<void> {
    await tx.$executeRaw`
      UPDATE "LostAlert" SET "lastSeenLocation" = ${pointSql(point)}
      WHERE id = ${id}::uuid`;
  }

  async readLastSeen(ids: string[]): Promise<Map<string, LatLng>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; lat: number; lng: number }[]
    >`
      SELECT id, ST_Y("lastSeenLocation"::geometry) AS lat, ST_X("lastSeenLocation"::geometry) AS lng
      FROM "LostAlert"
      WHERE id::text = ANY(${ids}::text[]) AND "lastSeenLocation" IS NOT NULL`;
    return new Map(
      rows.map((r) => [r.id, { lat: Number(r.lat), lng: Number(r.lng) }]),
    );
  }

  /**
   * ACTIVE alerts whose last-seen point is within `radiusKm` of `point` and whose owner is
   * not in `hiddenUserIds`, newest first with keyset on (createdAt, id). Returns `take` rows.
   */
  async nearby(params: {
    point: LatLng;
    radiusKm: number;
    hiddenUserIds: string[];
    cursor: CursorKey | null;
    take: number;
  }): Promise<AlertNearbyHit[]> {
    const { point, radiusKm, hiddenUserIds, cursor, take } = params;
    // Dates go as ISO text converted to the column type (timestamp without time zone, UTC).
    const cursorSql = cursor
      ? Prisma.sql`AND (a."createdAt", a.id) < (
          (${cursor.createdAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),
          ${cursor.id}::uuid)`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { id: string; createdAt: Date; distanceM: number }[]
    >`
      WITH q AS (SELECT ${pointSql(point)} AS geog)
      SELECT a.id, a."createdAt", ST_Distance(a."lastSeenLocation", q.geog) AS "distanceM"
      FROM "LostAlert" a, q
      WHERE a.status = 'ACTIVE'
        AND a."lastSeenLocation" IS NOT NULL
        AND a."ownerId"::text <> ALL(${hiddenUserIds}::text[])
        AND ST_DWithin(a."lastSeenLocation", q.geog, ${radiusKm * 1000}::float8)
        ${cursorSql}
      ORDER BY a."createdAt" DESC, a.id DESC
      LIMIT ${take}`;
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      distanceM: Number(r.distanceM),
    }));
  }

  // ---------- sightings ----------

  async setSightingPoints(
    tx: Db,
    id: string,
    points: SightingPoints,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE "Sighting"
      SET location = ${pointSql(points.exact)}, "publicLocation" = ${pointSql(points.public)}
      WHERE id = ${id}::uuid`;
  }

  async readSightingPoints(
    ids: string[],
  ): Promise<Map<string, SightingPoints>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; lat: number; lng: number; plat: number; plng: number }[]
    >`
      SELECT id,
             ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
             ST_Y("publicLocation"::geometry) AS plat, ST_X("publicLocation"::geometry) AS plng
      FROM "Sighting"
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
}
