import { Injectable } from '@nestjs/common';
import { type OrganizationKind } from '@patudos/shared';
import { type LatLng } from '../common/geo.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type OrgCursorKey } from './org-cursor.js';
import { publicOrgSql } from './org-visibility.js';

type Db = Prisma.TransactionClient;

export type OrgNearbyHit = OrgCursorKey;

const pointSql = (p: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}::float8, ${p.lat}::float8), 4326)::geography`;

/**
 * Geographic SQL for organizations. `location` is a PostGIS geography column Prisma cannot
 * read or write; parameterised queries only. The point is exact and public (decision O5):
 * no fuzz on write or read.
 */
@Injectable()
export class OrganizationsGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async setLocation(tx: Db, id: string, point: LatLng): Promise<void> {
    await tx.$executeRaw`
      UPDATE "Organization" SET location = ${pointSql(point)}
      WHERE id = ${id}::uuid`;
  }

  async readLocations(ids: string[]): Promise<Map<string, LatLng>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; lat: number; lng: number }[]
    >`
      SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM "Organization"
      WHERE id::text = ANY(${ids}::text[]) AND location IS NOT NULL`;
    return new Map(
      rows.map((r) => [r.id, { lat: Number(r.lat), lng: Number(r.lng) }]),
    );
  }

  /**
   * Public organizations (org-visibility.ts) within `radiusKm` of `point`, nearest first —
   * keyset on (distance ASC, id ASC), decision 71 — optionally of one `kind`, leaving out
   * users hidden for the viewer. Returns `take` rows.
   */
  async nearby(params: {
    point: LatLng;
    radiusKm: number;
    kind: OrganizationKind | null;
    hiddenUserIds: string[];
    cursor: OrgCursorKey | null;
    take: number;
  }): Promise<OrgNearbyHit[]> {
    const { point, radiusKm, kind, hiddenUserIds, cursor, take } = params;
    const kindSql = kind
      ? Prisma.sql`AND o.kind::text = ${kind}::text`
      : Prisma.empty;
    const cursorSql = cursor
      ? Prisma.sql`AND (d."distanceM", d.id) > (${cursor.distanceM}::float8, ${cursor.id}::uuid)`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { id: string; distanceM: number }[]
    >`
      WITH q AS (SELECT ${pointSql(point)} AS geog),
      d AS (
        SELECT o.id, ST_Distance(o.location, q.geog) AS "distanceM"
        FROM "Organization" o, q
        WHERE ${publicOrgSql('o')}
          AND o.location IS NOT NULL
          AND o."userId"::text <> ALL(${hiddenUserIds}::text[])
          AND ST_DWithin(o.location, q.geog, ${radiusKm * 1000}::float8)
          ${kindSql}
      )
      SELECT d.id, d."distanceM" FROM d
      WHERE TRUE ${cursorSql}
      ORDER BY d."distanceM" ASC, d.id ASC
      LIMIT ${take}`;
    return rows.map((r) => ({ id: r.id, distanceM: Number(r.distanceM) }));
  }
}
