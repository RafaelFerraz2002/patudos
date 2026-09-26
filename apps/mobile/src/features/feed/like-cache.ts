import { type Post } from '@patudos/shared';
import { type PostPage } from '@/api/posts';

/**
 * Applies `update` to the post with `postId` in every cached page. Pages (and the array) that
 * do not contain the post keep their identity so React Query skips re-rendering them.
 */
export function updatePostInPages(
  pages: PostPage[],
  postId: string,
  update: (post: Post) => Post,
): PostPage[] {
  let changed = false;
  const next = pages.map((page) => {
    const index = page.items.findIndex((p) => p.id === postId);
    if (index === -1) return page;
    const current = page.items[index] as Post;
    const updated = update(current);
    if (updated === current) return page;
    changed = true;
    const items = page.items.slice();
    items[index] = updated;
    return { ...page, items };
  });
  return changed ? next : pages;
}

/** Optimistic like/unlike on a single post. Idempotent and never lets the count go negative. */
export function applyLike(post: Post, liked: boolean): Post {
  if (post.likedByMe === liked) return post;
  return {
    ...post,
    likedByMe: liked,
    likesCount: Math.max(0, post.likesCount + (liked ? 1 : -1)),
  };
}

export function applyLikeToPages(pages: PostPage[], postId: string, liked: boolean): PostPage[] {
  return updatePostInPages(pages, postId, (post) => applyLike(post, liked));
}

export function applyCommentDelta(post: Post, delta: number): Post {
  return { ...post, commentsCount: Math.max(0, post.commentsCount + delta) };
}

export function applyCommentDeltaToPages(
  pages: PostPage[],
  postId: string,
  delta: number,
): PostPage[] {
  return updatePostInPages(pages, postId, (post) => applyCommentDelta(post, delta));
}

/** Drops a post from every page (after a delete or a block). Pages without it keep identity. */
export function removePostFromPages(pages: PostPage[], postId: string): PostPage[] {
  let changed = false;
  const next = pages.map((page) => {
    if (!page.items.some((p) => p.id === postId)) return page;
    changed = true;
    return { ...page, items: page.items.filter((p) => p.id !== postId) };
  });
  return changed ? next : pages;
}

export function removeAuthorFromPages(pages: PostPage[], authorId: string): PostPage[] {
  let changed = false;
  const next = pages.map((page) => {
    if (!page.items.some((p) => p.author.id === authorId)) return page;
    changed = true;
    return { ...page, items: page.items.filter((p) => p.author.id !== authorId) };
  });
  return changed ? next : pages;
}

/** Finds a post in any cached page (used to seed the detail screen instantly). */
export function findPostInPages(pages: PostPage[] | undefined, postId: string): Post | undefined {
  if (!pages) return undefined;
  for (const page of pages) {
    const found = page.items.find((p) => p.id === postId);
    if (found) return found;
  }
  return undefined;
}
