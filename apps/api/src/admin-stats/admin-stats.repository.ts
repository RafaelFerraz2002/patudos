import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/** One row of counts; medians and means are null (or NaN) when there is nothing to aggregate. */
export interface AdminStatsRow {
  alertsCreated: number;
  alertsFound: number;
  alertsCancelled: number;
  alertsStillActive: number;
  medianHoursToFound: number | null;
  alertsFoundInRange: number;
  notifiedMedian: number | null;
  sightingsCreated: number;
  sightingsPerAlertMean: number | null;
  sightingsPerAlertMedian: number | null;
  activeAlertsNow: number;
  activeAlertZonesNow: number;
  usersCreated: number;
  foundReportsCreated: number;
  qrScansCreated: number;
}

/**
 * The admin statistics in one parameterised query (decisions 194, 195). `from`/`to` are
 * inclusive Lisbon calendar days: the bounds are `[from 00:00, to + 1 00:00)` in Lisbon,
 * converted to the UTC `TIMESTAMP(3)` columns, so DST changes shift nothing. The cohort `a` is
 * the alerts created in the range, in their current state. Only aggregates leave the database.
 */
@Injectable()
export class AdminStatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async read(from: string, to: string): Promise<AdminStatsRow> {
    const [row] = await this.prisma.$queryRaw<AdminStatsRow[]>`
      WITH b AS (
        SELECT ((${from}::date)::timestamp AT TIME ZONE 'Europe/Lisbon') AT TIME ZONE 'UTC' AS lo,
               ((${to}::date + 1)::timestamp AT TIME ZONE 'Europe/Lisbon') AT TIME ZONE 'UTC' AS hi
      ),
      a AS (
        SELECT la.id, la.status, la."createdAt", la."resolvedAt", la."notifiedCount"
        FROM "LostAlert" la, b
        WHERE la."createdAt" >= b.lo AND la."createdAt" < b.hi
      ),
      s AS (
        SELECT a.id, count(si.id)::int AS n
        FROM a LEFT JOIN "Sighting" si ON si."alertId" = a.id
        GROUP BY a.id
      )
      SELECT
        (SELECT count(*)::int FROM a) AS "alertsCreated",
        (SELECT count(*)::int FROM a WHERE status = 'FOUND') AS "alertsFound",
        (SELECT count(*)::int FROM a WHERE status = 'CANCELLED') AS "alertsCancelled",
        (SELECT count(*)::int FROM a WHERE status = 'ACTIVE') AS "alertsStillActive",
        (SELECT percentile_cont(0.5) WITHIN GROUP (
            ORDER BY extract(epoch FROM "resolvedAt" - "createdAt") / 3600)
           FROM a WHERE status = 'FOUND' AND "resolvedAt" IS NOT NULL
        )::float8 AS "medianHoursToFound",
        (SELECT count(*)::int FROM "LostAlert" la, b
           WHERE la.status = 'FOUND' AND la."resolvedAt" >= b.lo AND la."resolvedAt" < b.hi
        ) AS "alertsFoundInRange",
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY "notifiedCount")
           FROM a WHERE "notifiedCount" IS NOT NULL
        )::float8 AS "notifiedMedian",
        (SELECT count(*)::int FROM "Sighting" si, b
           WHERE si."createdAt" >= b.lo AND si."createdAt" < b.hi
        ) AS "sightingsCreated",
        (SELECT avg(n)::float8 FROM s) AS "sightingsPerAlertMean",
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY n) FROM s)::float8
          AS "sightingsPerAlertMedian",
        (SELECT count(*)::int FROM "LostAlert" WHERE status = 'ACTIVE') AS "activeAlertsNow",
        -- Same predicate as the push fan-out (alert-zone.geo.repository usersCovering).
        (SELECT count(*)::int FROM "AlertZone" z JOIN "User" u ON u.id = z."userId"
           WHERE z.enabled AND z.location IS NOT NULL AND u.status <> 'SUSPENDED'
        ) AS "activeAlertZonesNow",
        (SELECT count(*)::int FROM "User" u, b
           WHERE u."createdAt" >= b.lo AND u."createdAt" < b.hi
        ) AS "usersCreated",
        (SELECT count(*)::int FROM "FoundReport" f, b
           WHERE f."createdAt" >= b.lo AND f."createdAt" < b.hi
        ) AS "foundReportsCreated",
        (SELECT count(*)::int FROM "QrScan" q, b
           WHERE q."createdAt" >= b.lo AND q."createdAt" < b.hi
        ) AS "qrScansCreated"`;
    return row!;
  }
}
