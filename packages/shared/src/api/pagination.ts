import { z } from 'zod';

export const PAGE_DEFAULT_LIMIT = 20;
export const PAGE_MAX_LIMIT = 50;

/** Query params every list endpoint accepts. Cursor is opaque (base64 of createdAt|id). */
export const cursorQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX_LIMIT).default(PAGE_DEFAULT_LIMIT),
});
export type CursorQuery = z.infer<typeof cursorQuerySchema>;

export function cursorPageSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}
export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}
