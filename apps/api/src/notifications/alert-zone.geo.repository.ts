import { Injectable } from '@nestjs/common';
import { type LatLng } from '../common/geo.js';
import { type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface StoredZone {
  location: LatLng | null;
  radiusM: number;
  enabled: boolean;
  updatedAt: Date;
}

export interface ZoneHit {
  userId: string;
  /** Metres from the query point to the (already shifted) zone centre. */
  distanceM: number;
}

/** `AlertZone.location` is a PostGIS geography column Prisma cannot read or write. */
@Injectable()
export class AlertZoneGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async setLocation(
    userId: string,
    point: LatLng,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE "AlertZone"
      SET location = ST_SetSRID(ST_MakePoint(${point.lng}::float8, ${point.lat}::float8), 4326)::geography
      WHERE "userId" = ${userId}::uuid`;
  }

  async find(userId: string): Promise<StoredZone | null> {
    const rows = await this.prisma.$queryRaw<
      {
        lat: number | null;
        lng: number | null;
        radiusM: number;
        enabled: boolean;
        updatedAt: Date;
      }[]
    >`
      SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
             "radiusM", enabled, "updatedAt"
      FROM "AlertZone" WHERE "userId" = ${userId}::uuid`;
    const row = rows[0];
    if (!row) return null;
    return {
      location:
        row.lat === null || row.lng === null
          ? null
          : { lat: Number(row.lat), lng: Number(row.lng) },
      radiusM: row.radiusM,
      enabled: row.enabled,
      updatedAt: row.updatedAt,
    };
  }

  /** Users with an enabled zone covering `point`, minus `excludedUserIds` and suspended accounts. */
  async usersCovering(
    point: LatLng,
    excludedUserIds: string[],
  ): Promise<ZoneHit[]> {
    const rows = await this.prisma.$queryRaw<
      { userId: string; distanceM: number }[]
    >`
      WITH q AS (
        SELECT ST_SetSRID(ST_MakePoint(${point.lng}::float8, ${point.lat}::float8), 4326)::geography AS geog
      )
      SELECT z."userId", ST_Distance(z.location, q.geog) AS "distanceM"
      FROM "AlertZone" z
      JOIN "User" u ON u.id = z."userId"
      CROSS JOIN q
      WHERE z.enabled
        AND u.status <> 'SUSPENDED'
        AND z.location IS NOT NULL
        AND ST_DWithin(z.location, q.geog, z."radiusM")
        AND z."userId"::text <> ALL(${excludedUserIds}::text[])`;
    return rows.map((r) => ({
      userId: r.userId,
      distanceM: Number(r.distanceM),
    }));
  }
}
