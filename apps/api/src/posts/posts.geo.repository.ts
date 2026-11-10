import { Injectable } from '@nestjs/common';
import { type CursorKey } from '../common/pagination/cursor.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type LatLng } from '../common/geo.js';

export interface NearbyHit extends CursorKey {
  /** Metres from the query point to the (already fuzzed) post location. */
  distanceM: number;
}

/**
 * Geographic SQL for posts. `Post.location` is a PostGIS geography column Prisma cannot
 * read, so the nearby feed selects ids + distance here (GiST index via ST_DWithin) and
 * the service hydrates the rows with Prisma afterwards.
 */
@Injectable()
export class PostsGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * PUBLIC, non-hidden posts with a location within `radiusKm` of `point`, whose author is
   * not in `hiddenUserIds` and not suspended, newest first with keyset on (createdAt, id). Returns `take` rows.
   */
  async nearby(params: {
    point: LatLng;
    radiusKm: number;
    hiddenUserIds: string[];
    cursor: CursorKey | null;
    take: number;
  }): Promise<NearbyHit[]> {
    const { point, radiusKm, hiddenUserIds, cursor, take } = params;
    const radiusM = radiusKm * 1000;
    // Prisma serialises Dates loosely; send ISO text and convert explicitly to the
    // column type (timestamp without time zone, stored in UTC).
    const cursorSql = cursor
      ? Prisma.sql`AND (p."createdAt", p.id) < (
          (${cursor.createdAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),
          ${cursor.id}::uuid)`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { id: string; createdAt: Date; distanceM: number }[]
    >`
      WITH q AS (
        SELECT ST_SetSRID(ST_MakePoint(${point.lng}::float8, ${point.lat}::float8), 4326)::geography AS geog
      )
      SELECT p.id, p."createdAt", ST_Distance(p.location, q.geog) AS "distanceM"
      FROM "Post" p, q
      WHERE p.location IS NOT NULL
        AND p.visibility = 'PUBLIC'
        AND p."hiddenAt" IS NULL
        AND p."authorId"::text <> ALL(${hiddenUserIds}::text[])
        AND EXISTS (SELECT 1 FROM "User" u WHERE u.id = p."authorId" AND u.status = 'ACTIVE')
        AND ST_DWithin(p.location, q.geog, ${radiusM}::float8)
        ${cursorSql}
      ORDER BY p."createdAt" DESC, p.id DESC
      LIMIT ${take}`;
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      distanceM: Number(r.distanceM),
    }));
  }
}
