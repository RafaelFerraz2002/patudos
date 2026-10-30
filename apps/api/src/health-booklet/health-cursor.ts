import { HttpStatus } from '@nestjs/common';
import { isValidIsoDate } from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import { isCursorId } from '../common/pagination/cursor.js';

/**
 * Keyset of the health booklet lists — an exception to the (createdAt DESC, id DESC) rule
 * (decision 143), like the org cursor: the upcoming list is (nextDueAt ASC, id ASC), an opaque
 * base64url of `YYYY-MM-DD|id`; the history (date DESC, createdAt DESC, id DESC) has its own
 * cursor below (decision 177).
 */
export interface HealthCursorKey {
  /** `date` (history) or `nextDueAt` (upcoming) of the last item. */
  day: string;
  id: string;
}

export function encodeHealthCursor(key: HealthCursorKey): string {
  return Buffer.from(`${key.day}|${key.id}`, 'utf8').toString('base64url');
}

export function decodeHealthCursor(
  cursor: string | undefined,
): HealthCursorKey | null {
  if (!cursor) return null;
  const [day, id, ...rest] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  if (rest.length > 0 || !isValidIsoDate(day) || !isCursorId(id)) {
    throw new AppError(
      'INVALID_CURSOR',
      HttpStatus.BAD_REQUEST,
      'Malformed cursor',
    );
  }
  return { day, id };
}

/** Keyset of the history: same-day entries newest-written first, like `latestInSeries`. */
export interface HealthHistoryCursorKey {
  day: string;
  /** `createdAt` of the last item (ISO timestamp, ms). */
  at: Date;
  id: string;
}

export function encodeHistoryCursor(key: HealthHistoryCursorKey): string {
  return Buffer.from(
    `${key.day}|${key.at.toISOString()}|${key.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeHistoryCursor(
  cursor: string | undefined,
): HealthHistoryCursorKey | null {
  if (!cursor) return null;
  const [day, at, id, ...rest] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const atDate = at ? new Date(at) : null;
  if (
    rest.length > 0 ||
    !isValidIsoDate(day) ||
    !atDate ||
    Number.isNaN(atDate.getTime()) ||
    !isCursorId(id)
  ) {
    throw new AppError(
      'INVALID_CURSOR',
      HttpStatus.BAD_REQUEST,
      'Malformed cursor',
    );
  }
  return { day, at: atDate, id };
}
