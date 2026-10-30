import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';
import { isCursorId } from '../common/pagination/cursor.js';
import { type Prisma } from '../generated/prisma/client.js';

/**
 * Keyset of the match lists, most likely first: (score DESC, createdAt DESC, id DESC). The
 * shared `common/pagination/cursor.ts` only knows (createdAt, id), so this one is written by
 * hand (like Follow/Block); the cursor stays opaque base64url (`score|createdAt|id`).
 */
export interface MatchCursorKey {
  score: number;
  createdAt: Date;
  id: string;
}

export const matchOrderBy = [
  { score: 'desc' },
  { createdAt: 'desc' },
  { id: 'desc' },
] as const satisfies Prisma.MatchOrderByWithRelationInput[];

export function encodeMatchCursor(key: MatchCursorKey): string {
  return Buffer.from(
    `${key.score}|${key.createdAt.toISOString()}|${key.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeMatchCursor(
  cursor: string | undefined,
): MatchCursorKey | null {
  if (!cursor) return null;
  const [scoreRaw, at, id, ...rest] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const score = Number(scoreRaw);
  const createdAt = new Date(at ?? '');
  if (
    rest.length > 0 ||
    !/^-?\d+$/.test(scoreRaw ?? '') ||
    Number.isNaN(createdAt.getTime()) ||
    !isCursorId(id)
  ) {
    throw new AppError(
      'INVALID_CURSOR',
      HttpStatus.BAD_REQUEST,
      'Malformed cursor',
    );
  }
  return { score, createdAt, id: id! };
}

/** Rows strictly after `key` in (score DESC, createdAt DESC, id DESC) order. */
export function matchCursorWhere(
  key: MatchCursorKey | null,
): Prisma.MatchWhereInput {
  if (!key) return {};
  return {
    OR: [
      { score: { lt: key.score } },
      { score: key.score, createdAt: { lt: key.createdAt } },
      { score: key.score, createdAt: key.createdAt, id: { lt: key.id } },
    ],
  };
}
