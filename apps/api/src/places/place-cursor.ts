import { HttpStatus } from '@nestjs/common';
import { PLACE_SOURCES, type PlaceSource } from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import { isCursorId } from '../common/pagination/cursor.js';

/**
 * Keyset of `GET /places/nearby`, nearest first: (distance ASC, source ASC, id ASC) — 'ORG'
 * sorts before 'OSM', so at equal distance the verified organization comes first. Opaque
 * base64url of `distanceM|source|id`; the distance keeps full double precision (like
 * org-cursor.ts) so the next page compares against exactly the value PostGIS returned.
 */
export interface PlaceCursorKey {
  /** Metres from the query point, as returned by ST_Distance. */
  distanceM: number;
  source: PlaceSource;
  id: string;
}

const NUMBER = /^\d+(\.\d+)?(e[+-]?\d+)?$/i;

export function encodePlaceCursor(key: PlaceCursorKey): string {
  return Buffer.from(
    `${key.distanceM}|${key.source}|${key.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodePlaceCursor(
  cursor: string | undefined,
): PlaceCursorKey | null {
  if (!cursor) return null;
  const [distanceRaw, source, id, ...rest] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const distanceM = Number(distanceRaw);
  if (
    rest.length > 0 ||
    !NUMBER.test(distanceRaw ?? '') ||
    !Number.isFinite(distanceM) ||
    !PLACE_SOURCES.includes(source as PlaceSource) ||
    !isCursorId(id)
  ) {
    throw new AppError(
      'INVALID_CURSOR',
      HttpStatus.BAD_REQUEST,
      'Malformed cursor',
    );
  }
  return { distanceM, source: source as PlaceSource, id: id! };
}
