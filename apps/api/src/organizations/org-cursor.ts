import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';
import { isCursorId } from '../common/pagination/cursor.js';

/**
 * Keyset of `GET /organizations/nearby`, nearest first: (distance ASC, id ASC) — an exception
 * to the (createdAt DESC, id DESC) rule (decision 71), written by hand like the match cursor.
 * Opaque base64url of `distanceM|id`; the distance keeps full double precision so the next
 * page compares against exactly the value PostGIS returned.
 */
export interface OrgCursorKey {
  /** Metres from the query point, as returned by ST_Distance. */
  distanceM: number;
  id: string;
}

const NUMBER = /^\d+(\.\d+)?(e[+-]?\d+)?$/i;

export function encodeOrgCursor(key: OrgCursorKey): string {
  return Buffer.from(`${key.distanceM}|${key.id}`, 'utf8').toString(
    'base64url',
  );
}

export function decodeOrgCursor(
  cursor: string | undefined,
): OrgCursorKey | null {
  if (!cursor) return null;
  const [distanceRaw, id, ...rest] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const distanceM = Number(distanceRaw);
  if (
    rest.length > 0 ||
    !NUMBER.test(distanceRaw ?? '') ||
    !Number.isFinite(distanceM) ||
    !isCursorId(id)
  ) {
    throw new AppError(
      'INVALID_CURSOR',
      HttpStatus.BAD_REQUEST,
      'Malformed cursor',
    );
  }
  return { distanceM, id: id! };
}
