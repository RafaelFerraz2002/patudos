import { Injectable } from '@nestjs/common';
import {
  type Color,
  MATCH_MAX_DISTANCE_KM,
  MATCH_WINDOW_AFTER_MS,
  MATCH_WINDOW_BEFORE_MS,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import { type LatLng } from '../common/geo.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type FoundCandidate, type LostCandidate } from './match-strategy.js';

/** Hard radius of rules-v1 (PLAN §4), in metres for ST_DWithin. */
export const CANDIDATE_RADIUS_M = MATCH_MAX_DISTANCE_KM * 1000;

const pointSql = (p: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}::float8, ${p.lat}::float8), 4326)::geography`;

/** Dates go as ISO text converted to the column type (timestamp without time zone, UTC). */
const tsSql = (d: Date) =>
  Prisma.sql`(${d.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

interface LostRow {
  alertId: string;
  ownerId: string;
  animalName: string;
  species: Species;
  size: Size;
  colors: Color[];
  sex: Sex;
  lastSeenAt: Date;
  lat: number;
  lng: number;
}

interface FoundRow {
  foundReportId: string;
  reporterId: string;
  species: Species;
  size: Size;
  colors: Color[];
  sex: Sex;
  foundAt: Date;
  lat: number;
  lng: number;
}

/** The snapshot frozen on the alert (not the live animal) is what gets matched. */
const lostColumns = Prisma.sql`
  a.id AS "alertId", a."ownerId", a.snapshot->>'name' AS "animalName",
  a.snapshot->>'species' AS species, a.snapshot->>'size' AS size,
  ARRAY(SELECT jsonb_array_elements_text(a.snapshot->'colors')) AS colors,
  a.snapshot->>'sex' AS sex, a."lastSeenAt",
  ST_Y(a."lastSeenLocation"::geometry) AS lat, ST_X(a."lastSeenLocation"::geometry) AS lng`;

const foundColumns = Prisma.sql`
  f.id AS "foundReportId", f."reporterId", f.species::text AS species,
  f.size::text AS size, f.colors::text[] AS colors, f.sex::text AS sex, f."foundAt",
  ST_Y(f.location::geometry) AS lat, ST_X(f.location::geometry) AS lng`;

function toLost(r: LostRow): LostCandidate {
  return {
    alertId: r.alertId,
    ownerId: r.ownerId,
    animalName: r.animalName,
    species: r.species,
    size: r.size,
    colors: r.colors,
    sex: r.sex,
    lastSeenAt: r.lastSeenAt,
    lastSeenLocation: { lat: Number(r.lat), lng: Number(r.lng) },
  };
}

function toFound(r: FoundRow): FoundCandidate {
  return {
    foundReportId: r.foundReportId,
    reporterId: r.reporterId,
    species: r.species,
    size: r.size,
    colors: r.colors,
    sex: r.sex,
    foundAt: r.foundAt,
    location: { lat: Number(r.lat), lng: Number(r.lng) },
  };
}

/**
 * Geographic SQL of matching: loads alerts and found reports as match inputs and runs the
 * rules-v1 candidate queries (hard filters in SQL: status, species, radius, date window).
 * Reads the exact points (`lastSeenLocation`, `FoundReport.location`); parameterised only.
 */
@Injectable()
export class MatchingGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The alert as a match input, or null unless it is ACTIVE with a last-seen point. */
  async lostById(alertId: string): Promise<LostCandidate | null> {
    const rows = await this.prisma.$queryRaw<LostRow[]>`
      SELECT ${lostColumns}
      FROM "LostAlert" a
      WHERE a.id = ${alertId}::uuid AND a.status = 'ACTIVE'
        AND a."lastSeenLocation" IS NOT NULL`;
    return rows[0] ? toLost(rows[0]) : null;
  }

  /** The found report as a match input, or null unless it is OPEN with a location. */
  async foundById(foundReportId: string): Promise<FoundCandidate | null> {
    const rows = await this.prisma.$queryRaw<FoundRow[]>`
      SELECT ${foundColumns}
      FROM "FoundReport" f
      WHERE f.id = ${foundReportId}::uuid AND f.status = 'OPEN'
        AND f.location IS NOT NULL`;
    return rows[0] ? toFound(rows[0]) : null;
  }

  /**
   * ACTIVE alerts of the same species within 30 km of a found animal whose last sighting
   * falls in [foundAt − 60 d, foundAt + 1 d].
   */
  async candidatesForFound(found: {
    species: Species;
    point: LatLng;
    foundAt: Date;
  }): Promise<LostCandidate[]> {
    const from = new Date(found.foundAt.getTime() - MATCH_WINDOW_AFTER_MS);
    const to = new Date(found.foundAt.getTime() + MATCH_WINDOW_BEFORE_MS);
    const rows = await this.prisma.$queryRaw<LostRow[]>`
      SELECT ${lostColumns}
      FROM "LostAlert" a
      WHERE a.status = 'ACTIVE'
        AND a."lastSeenLocation" IS NOT NULL
        AND a.snapshot->>'species' = ${found.species}
        AND ST_DWithin(a."lastSeenLocation", ${pointSql(found.point)}, ${CANDIDATE_RADIUS_M}::float8)
        AND a."lastSeenAt" BETWEEN ${tsSql(from)} AND ${tsSql(to)}`;
    return rows.map(toLost);
  }

  /**
   * OPEN found reports of the same species within 30 km of an alert's last-seen point,
   * found in [lastSeenAt − 1 d, lastSeenAt + 60 d].
   */
  async candidatesForAlert(alert: {
    species: Species;
    point: LatLng;
    lastSeenAt: Date;
  }): Promise<FoundCandidate[]> {
    const from = new Date(alert.lastSeenAt.getTime() - MATCH_WINDOW_BEFORE_MS);
    const to = new Date(alert.lastSeenAt.getTime() + MATCH_WINDOW_AFTER_MS);
    const rows = await this.prisma.$queryRaw<FoundRow[]>`
      SELECT ${foundColumns}
      FROM "FoundReport" f
      WHERE f.status = 'OPEN'
        AND f.location IS NOT NULL
        AND f.species::text = ${alert.species}
        AND ST_DWithin(f.location, ${pointSql(alert.point)}, ${CANDIDATE_RADIUS_M}::float8)
        AND f."foundAt" BETWEEN ${tsSql(from)} AND ${tsSql(to)}`;
    return rows.map(toFound);
  }
}
