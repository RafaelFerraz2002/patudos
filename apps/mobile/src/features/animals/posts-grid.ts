import { type CursorPage, type Post } from '@patudos/shared';
import { type PostGridItem } from '@/components/ui/PostGrid';

export const POST_GRID_COLUMNS = 3;

/** One grid tile per post: the first photo's thumb, plus a badge when there are more photos. */
export function toGridItem(post: Pick<Post, 'id' | 'photos'>): PostGridItem {
  const first = post.photos[0];
  return {
    id: post.id,
    uri: first?.thumb.url ?? null,
    multiPhoto: post.photos.length > 1,
  };
}

/** Flattens infinite-query pages into grid tiles, dropping duplicates that cursors can repeat. */
export function toGridItems(pages: CursorPage<Post>[] | undefined): PostGridItem[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const items: PostGridItem[] = [];
  for (const page of pages) {
    for (const post of page.items) {
      if (seen.has(post.id)) continue;
      seen.add(post.id);
      items.push(toGridItem(post));
    }
  }
  return items;
}

/** Splits tiles into rows of `columns`; the last row is padded with `null` to keep widths even. */
export function chunkRows<T>(items: T[], columns = POST_GRID_COLUMNS): (T | null)[][] {
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    const row: (T | null)[] = items.slice(i, i + columns);
    while (row.length < columns) row.push(null);
    rows.push(row);
  }
  return rows;
}
