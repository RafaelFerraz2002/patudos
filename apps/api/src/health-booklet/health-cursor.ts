import { HttpStatus } from '@nestjs/common';
import { isValidIsoDate } from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import { isCursorId } from '../common/pagination/cursor.js';

/**
 * Keyset of the health booklet lists — an exception to the (createdAt DESC, id DESC) rule
 * (decision 143), like the org cursor: the history is (date DESC, id DESC) and the upcoming list
 * (nextDueAt ASC, id ASC). Opaque base64url of `YYYY-MM-DD|id`.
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
