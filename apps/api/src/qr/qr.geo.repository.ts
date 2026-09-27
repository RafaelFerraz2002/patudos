import { Injectable } from '@nestjs/common';
import { type LatLng } from '../common/geo.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Db = Prisma.TransactionClient;

/**
 * `QrScan.location` is a PostGIS geography column Prisma cannot read or write, so every
 * access goes through here (parameterised only). The point is exact: owner-only.
 */
@Injectable()
export class QrGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async setLocation(tx: Db, id: string, point: LatLng): Promise<void> {
    await tx.$executeRaw`
      UPDATE "QrScan"
      SET location = ST_SetSRID(ST_MakePoint(${point.lng}::float8, ${point.lat}::float8), 4326)::geography
      WHERE id = ${id}::uuid`;
  }

  async readLocations(ids: string[]): Promise<Map<string, LatLng>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; lat: number; lng: number }[]
    >`
      SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM "QrScan"
      WHERE id::text = ANY(${ids}::text[]) AND location IS NOT NULL`;
    return new Map(
      rows.map((r) => [r.id, { lat: Number(r.lat), lng: Number(r.lng) }]),
    );
  }
}
