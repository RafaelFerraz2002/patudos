import { Injectable } from '@nestjs/common';
import { type LatLng } from '../common/geo.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Stored points of a user's own rows, for the GDPR export. */
export interface ExportPoints {
  /** The stored (already fuzzed) point of each post: the exact one is never kept. */
  posts: Map<string, LatLng>;
  alerts: Map<string, LatLng>;
  foundReports: Map<string, LatLng>;
  sightings: Map<string, LatLng>;
  /** Finds the user sent from collar QR pages. */
  qrScans: Map<string, LatLng>;
  alertZone: LatLng | null;
  /** The user's organization (exact and public by design). */
  organization: LatLng | null;
}

type PointRow = { id: string; lat: number; lng: number };

const toMap = (rows: PointRow[]) =>
  new Map(rows.map((r) => [r.id, { lat: Number(r.lat), lng: Number(r.lng) }]));

/** Geography columns Prisma cannot read, for `UsersService.exportData`. */
@Injectable()
export class ExportGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async readForUser(userId: string): Promise<ExportPoints> {
    const [posts, alerts, foundReports, sightings, qrScans, zone, org] =
      await Promise.all([
        this.prisma.$queryRaw<PointRow[]>`
        SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "Post"
        WHERE "authorId" = ${userId}::uuid AND location IS NOT NULL`,
        this.prisma.$queryRaw<PointRow[]>`
        SELECT id, ST_Y("lastSeenLocation"::geometry) AS lat, ST_X("lastSeenLocation"::geometry) AS lng
        FROM "LostAlert"
        WHERE "ownerId" = ${userId}::uuid AND "lastSeenLocation" IS NOT NULL`,
        this.prisma.$queryRaw<PointRow[]>`
        SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "FoundReport"
        WHERE "reporterId" = ${userId}::uuid AND location IS NOT NULL`,
        this.prisma.$queryRaw<PointRow[]>`
        SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "Sighting"
        WHERE "reporterId" = ${userId}::uuid AND location IS NOT NULL`,
        this.prisma.$queryRaw<PointRow[]>`
        SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "QrScan"
        WHERE "scannerId" = ${userId}::uuid AND location IS NOT NULL`,
        this.prisma.$queryRaw<PointRow[]>`
        SELECT "userId" AS id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "AlertZone"
        WHERE "userId" = ${userId}::uuid AND location IS NOT NULL`,
        this.prisma.$queryRaw<PointRow[]>`
        SELECT "userId" AS id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "Organization"
        WHERE "userId" = ${userId}::uuid AND location IS NOT NULL`,
      ]);
    return {
      posts: toMap(posts),
      alerts: toMap(alerts),
      foundReports: toMap(foundReports),
      sightings: toMap(sightings),
      qrScans: toMap(qrScans),
      alertZone: toMap(zone).get(userId) ?? null,
      organization: toMap(org).get(userId) ?? null,
    };
  }
}
