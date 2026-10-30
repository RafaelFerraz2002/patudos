import { Injectable } from '@nestjs/common';
import {
  MAP_MAX_ITEMS,
  MAP_MAX_ORGS,
  type MapItemType,
  type OrganizationKind,
  type Species,
} from '@patudos/shared';
import { Prisma } from '../generated/prisma/client.js';
import { publicOrgSql } from '../organizations/org-visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type BBox } from './map-query.js';

export interface MapRow {
  type: MapItemType;
  id: string;
  lat: number;
  lng: number;
  /** Null on ORG rows. */
  species: Species | null;
  title: string;
  /** `Photo.variants` of the first READY photo, or an ORG's logo (null when there is none). */
  variants: unknown;
  at: Date;
  alertId: string | null;
  /** ORG rows only. */
  orgKind: OrganizationKind | null;
  slug: string | null;
}

export interface MapItemsParams {
  bbox: BBox;
  types: MapItemType[];
  species: Species | null;
  since: Date;
  hiddenUserIds: string[];
}

/**
 * Map pins in one parameterised query: ACTIVE alerts at their last-seen point (exact by
 * design, PLAN §2; every ACTIVE alert, whatever `since` — an animal missing for months is
 * still missing), OPEN found reports and SEEN sightings of ACTIVE alerts at their public
 * (fuzzed) point — never the exact one; `since` applies to those two. Content of users
 * hidden for the viewer (blocked either way) is left out, like in every other list.
 */
@Injectable()
export class MapGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first (`at DESC`); returns up to MAP_MAX_ITEMS + 1 rows so callers can flag truncation. */
  async items(params: MapItemsParams): Promise<MapRow[]> {
    const { bbox, types, species, since, hiddenUserIds } = params;
    // Timestamps are "timestamp without time zone" holding UTC (same as the nearby queries).
    const sinceSql = Prisma.sql`(${since.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
    const speciesSql = (col: Prisma.Sql) =>
      species ? Prisma.sql`AND ${col}::text = ${species}::text` : Prisma.empty;
    const wants = (type: MapItemType) =>
      Prisma.sql`${type}::text = ANY(${types}::text[])`;

    const rows = await this.prisma.$queryRaw<
      {
        type: MapItemType;
        id: string;
        lat: number;
        lng: number;
        species: Species;
        title: string;
        variants: unknown;
        at: Date;
        alertId: string | null;
      }[]
    >`
      WITH env AS (
        SELECT ST_MakeEnvelope(
          ${bbox.minLng}::float8, ${bbox.minLat}::float8,
          ${bbox.maxLng}::float8, ${bbox.maxLat}::float8, 4326)::geography AS geog
      )
      SELECT * FROM (
        SELECT 'ALERT'::text AS type, a.id,
               ST_Y(a."lastSeenLocation"::geometry) AS lat,
               ST_X(a."lastSeenLocation"::geometry) AS lng,
               an.species::text AS species, an.name AS title,
               (SELECT p.variants FROM "AlertPhoto" ap JOIN "Photo" p ON p.id = ap."photoId"
                 WHERE ap."alertId" = a.id AND p.status = 'READY'
                 ORDER BY ap.position LIMIT 1) AS variants,
               a."lastSeenAt" AS at, a.id AS "alertId"
        FROM "LostAlert" a
        JOIN "Animal" an ON an.id = a."animalId", env
        WHERE ${wants('ALERT')}
          AND a.status = 'ACTIVE'
          AND a."lastSeenLocation" IS NOT NULL
          AND a."ownerId"::text <> ALL(${hiddenUserIds}::text[])
          ${speciesSql(Prisma.sql`an.species`)}
          AND ST_Intersects(a."lastSeenLocation", env.geog)

        UNION ALL

        SELECT 'FOUND'::text, f.id,
               ST_Y(f."publicLocation"::geometry), ST_X(f."publicLocation"::geometry),
               f.species::text, f.species::text,
               (SELECT p.variants FROM "FoundReportPhoto" fp JOIN "Photo" p ON p.id = fp."photoId"
                 WHERE fp."foundReportId" = f.id AND p.status = 'READY'
                 ORDER BY fp.position LIMIT 1),
               f."foundAt", NULL::uuid
        FROM "FoundReport" f, env
        WHERE ${wants('FOUND')}
          AND f.status = 'OPEN'
          AND f."publicLocation" IS NOT NULL
          AND f."reporterId"::text <> ALL(${hiddenUserIds}::text[])
          AND f."foundAt" >= ${sinceSql}
          ${speciesSql(Prisma.sql`f.species`)}
          AND ST_Intersects(f."publicLocation", env.geog)

        UNION ALL

        SELECT 'SIGHTING'::text, s.id,
               ST_Y(s."publicLocation"::geometry), ST_X(s."publicLocation"::geometry),
               an.species::text, an.name,
               CASE WHEN p.status = 'READY' THEN p.variants END,
               s."seenAt", s."alertId"
        FROM "Sighting" s
        JOIN "LostAlert" a ON a.id = s."alertId"
        JOIN "Animal" an ON an.id = a."animalId"
        LEFT JOIN "Photo" p ON p.id = s."photoId", env
        WHERE ${wants('SIGHTING')}
          AND a.status = 'ACTIVE'
          AND s.kind = 'SEEN'
          AND s."locationProvided"
          AND s."publicLocation" IS NOT NULL
          AND a."ownerId"::text <> ALL(${hiddenUserIds}::text[])
          AND (s."reporterId" IS NULL OR s."reporterId"::text <> ALL(${hiddenUserIds}::text[]))
          AND s."seenAt" >= ${sinceSql}
          ${speciesSql(Prisma.sql`an.species`)}
          AND ST_Intersects(s."publicLocation", env.geog)
      ) items
      ORDER BY at DESC, id DESC
      LIMIT ${MAP_MAX_ITEMS + 1}`;

    return rows.map((r) => ({
      ...r,
      lat: Number(r.lat),
      lng: Number(r.lng),
      at: new Date(r.at),
      orgKind: null,
      slug: null,
    }));
  }

  /**
   * The ORG layer: public organizations (org-visibility.ts) at their exact address, which is
   * public on purpose (decision O5). Its own cap (MAP_MAX_ORGS, returns up to one more row to
   * flag truncation) so organizations never take room from alerts; the species filter and
   * `since` do not apply. Organizations hidden for the viewer (blocked either way) are left
   * out (decision 74).
   */
  async orgs(params: {
    bbox: BBox;
    hiddenUserIds: string[];
  }): Promise<MapRow[]> {
    const { bbox, hiddenUserIds } = params;
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        lat: number;
        lng: number;
        title: string;
        variants: unknown;
        at: Date;
        orgKind: OrganizationKind;
        slug: string;
      }[]
    >`
      SELECT o.id,
             ST_Y(o.location::geometry) AS lat, ST_X(o.location::geometry) AS lng,
             o.name AS title,
             CASE WHEN p.status = 'READY' THEN p.variants END AS variants,
             o."verifiedAt" AS at, o.kind::text AS "orgKind", o."publicSlug" AS slug
      FROM "Organization" o
      LEFT JOIN "Photo" p ON p.id = o."logoPhotoId"
      WHERE ${publicOrgSql('o')}
        AND o.location IS NOT NULL
        AND o."userId"::text <> ALL(${hiddenUserIds}::text[])
        AND ST_Intersects(o.location, ST_MakeEnvelope(
          ${bbox.minLng}::float8, ${bbox.minLat}::float8,
          ${bbox.maxLng}::float8, ${bbox.maxLat}::float8, 4326)::geography)
      ORDER BY o."verifiedAt" DESC, o.id DESC
      LIMIT ${MAP_MAX_ORGS + 1}`;
    return rows.map((r) => ({
      type: 'ORG',
      id: r.id,
      lat: Number(r.lat),
      lng: Number(r.lng),
      species: null,
      title: r.title,
      variants: r.variants,
      at: new Date(r.at),
      alertId: null,
      orgKind: r.orgKind,
      slug: r.slug,
    }));
  }
}
