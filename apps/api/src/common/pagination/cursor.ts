import { HttpStatus } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type CursorPage,
  PAGE_DEFAULT_LIMIT,
  PAGE_MAX_LIMIT,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { AppError } from '../errors/app-error.js';

/**
 * Keyset pagination on (createdAt DESC, id DESC). The cursor is the last item's
 * `createdAt|id`, base64url-encoded so clients treat it as opaque.
 */
export interface CursorKey {
  createdAt: Date;
  id: string;
}

export class CursorQueryDto {
  @ApiPropertyOptional({ description: 'Opaque cursor from the previous page' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ default: PAGE_DEFAULT_LIMIT, maximum: PAGE_MAX_LIMIT })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PAGE_MAX_LIMIT)
  limit: number = PAGE_DEFAULT_LIMIT;
}

export class CursorPageDto<T> implements CursorPage<T> {
  @ApiProperty({ isArray: true }) items!: T[];
  @ApiProperty({ nullable: true, type: String }) nextCursor!: string | null;
}

export function encodeCursor(key: CursorKey): string {
  return Buffer.from(
    `${key.createdAt.toISOString()}|${key.id}`,
    'utf8',
  ).toString('base64url');
}

const CURSOR_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * A cursor's id in canonical UUID form. Anything looser reaches a `::uuid` cast or a Prisma
 * UUID filter and becomes a 500 instead of 400 INVALID_CURSOR.
 */
export function isCursorId(id: string | undefined): id is string {
  return CURSOR_ID.test(id ?? '');
}

export function decodeCursor(cursor: string | undefined): CursorKey | null {
  if (!cursor) return null;
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const sep = raw.indexOf('|');
  const createdAt = new Date(raw.slice(0, sep));
  const id = raw.slice(sep + 1);
  if (sep < 1 || Number.isNaN(createdAt.getTime()) || !isCursorId(id)) {
    throw new AppError(
      'INVALID_CURSOR',
      HttpStatus.BAD_REQUEST,
      'Malformed cursor',
    );
  }
  return { createdAt, id };
}

/** Prisma `where` fragment selecting rows strictly after the cursor in (createdAt DESC, id DESC) order. */
export function cursorWhere(key: CursorKey | null) {
  if (!key) return {};
  return {
    OR: [
      { createdAt: { lt: key.createdAt } },
      { createdAt: key.createdAt, id: { lt: key.id } },
    ],
  };
}

export const cursorOrderBy = [{ createdAt: 'desc' }, { id: 'desc' }] as const;

/** Fetch `limit + 1` rows, then call this to trim and compute the next cursor. */
export function toPage<Row extends CursorKey, T>(
  rows: Row[],
  limit: number,
  map: (row: Row) => T,
): CursorPage<T> {
  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;
  const last = slice[slice.length - 1];
  return {
    items: slice.map(map),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}
