import { PLACE_KINDS, type PlaceKind } from '@patudos/shared';
import { type LatLng } from '../../common/geo.js';
import { type ParsedPlace } from './osm-parser.js';

/**
 * Pure checks and report of an OSM import (R8): never write an import that lost more than
 * 30% of the current rows (Overpass sometimes answers with partial results) unless the
 * operator says so, and never an empty one.
 */
export const SHRINK_THRESHOLD = 0.7;

export function planImport(
  existingCount: number,
  parsed: readonly ParsedPlace[],
  options: { allowShrink: boolean },
): { ok: boolean; reason?: string } {
  if (parsed.length === 0) {
    return { ok: false, reason: 'the response has no places; nothing written' };
  }
  if (
    !options.allowShrink &&
    existingCount > 0 &&
    parsed.length < existingCount * SHRINK_THRESHOLD
  ) {
    return {
      ok: false,
      reason: `only ${parsed.length} places against ${existingCount} in the database (below ${SHRINK_THRESHOLD * 100}%); re-run later or pass --allow-shrink if the drop is real`,
    };
  }
  return { ok: true };
}

export type Region = 'mainland' | 'madeira' | 'azores';

/** Rough boxes around the archipelagos; everything else in Portugal is the mainland. */
export function regionOf(point: LatLng): Region {
  if (
    point.lat >= 36.5 &&
    point.lat <= 40 &&
    point.lng >= -31.5 &&
    point.lng <= -24.5
  )
    return 'azores';
  if (
    point.lat >= 29.5 &&
    point.lat <= 33.5 &&
    point.lng >= -17.5 &&
    point.lng <= -15.5
  )
    return 'madeira';
  return 'mainland';
}

export interface ImportSummary {
  total: number;
  byKind: Record<PlaceKind, number>;
  byRegion: Record<Region, number>;
}

export function summarize(rows: readonly ParsedPlace[]): ImportSummary {
  const byKind = Object.fromEntries(PLACE_KINDS.map((k) => [k, 0])) as Record<
    PlaceKind,
    number
  >;
  const byRegion: Record<Region, number> = {
    mainland: 0,
    madeira: 0,
    azores: 0,
  };
  for (const row of rows) {
    byKind[row.kind] += 1;
    byRegion[regionOf(row.location)] += 1;
  }
  return { total: rows.length, byKind, byRegion };
}
