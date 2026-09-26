import { HttpStatus } from '@nestjs/common';
import {
  COMMON_ERROR_CODES,
  MAP_ITEM_TYPES,
  type MapItemType,
} from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';

/** Widest bbox the map accepts, on each axis (keeps the query and the payload bounded). */
export const MAP_MAX_SPAN_DEG = 2;
/** Default look-back of `since`. */
export const MAP_DEFAULT_SINCE_DAYS = 30;

const DAY_MS = 86_400_000;
const NUMBER = /^-?\d+(\.\d+)?$/;

export interface BBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

/** Same shape as the validation pipe's errors: 422 with `details: [{ field, constraints }]`. */
function invalid(field: string, message: string): AppError {
  return new AppError(
    COMMON_ERROR_CODES.VALIDATION_ERROR,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Validation failed',
    [{ field, constraints: [message] }],
  );
}

/**
 * Parses "minLng,minLat,maxLng,maxLat". 422 VALIDATION_ERROR (field `bbox`) when malformed,
 * out of range, min ≥ max, or wider than MAP_MAX_SPAN_DEG on either axis.
 */
export function parseBbox(raw: string): BBox {
  const parts = raw.split(',');
  if (parts.length !== 4 || !parts.every((p) => NUMBER.test(p))) {
    throw invalid('bbox', 'bbox must be "minLng,minLat,maxLng,maxLat"');
  }
  const [minLng, minLat, maxLng, maxLat] = parts.map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const inRange =
    [minLng, maxLng].every((v) => v >= -180 && v <= 180) &&
    [minLat, maxLat].every((v) => v >= -90 && v <= 90);
  if (!inRange) throw invalid('bbox', 'bbox is out of range');
  if (minLng >= maxLng || minLat >= maxLat) {
    throw invalid('bbox', 'bbox min must be lower than max');
  }
  if (
    maxLng - minLng > MAP_MAX_SPAN_DEG ||
    maxLat - minLat > MAP_MAX_SPAN_DEG
  ) {
    throw invalid(
      'bbox',
      `bbox cannot span more than ${MAP_MAX_SPAN_DEG}° on either axis`,
    );
  }
  return { minLng, minLat, maxLng, maxLat };
}

/** CSV subset of MAP_ITEM_TYPES (default: all). Unknown values → 422 (field `types`). */
export function parseMapTypes(raw: string | undefined): MapItemType[] {
  if (raw === undefined || raw === '') return [...MAP_ITEM_TYPES];
  const values = raw.split(',').map((v) => v.trim());
  const known = new Set<string>(MAP_ITEM_TYPES);
  if (!values.every((v) => known.has(v))) {
    throw invalid(
      'types',
      `types must be a comma-separated subset of ${MAP_ITEM_TYPES.join(', ')}`,
    );
  }
  return [...new Set(values)] as MapItemType[];
}

/** `since` as a Date; defaults to MAP_DEFAULT_SINCE_DAYS before `now`. */
export function resolveSince(since: string | undefined, now: Date): Date {
  return since
    ? new Date(since)
    : new Date(now.getTime() - MAP_DEFAULT_SINCE_DAYS * DAY_MS);
}
