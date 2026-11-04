import { type Prisma } from '../generated/prisma/client.js';
import { activeAccount } from '../users/active-account.js';

/**
 * The single definition of "can this viewer see this post". Every read (single post,
 * likes, comments, animal grid, following feed) goes through it so they all agree:
 *  - the author's account is not suspended;
 *  - the author is not hidden for the viewer (blocked either way);
 *  - the post is not hidden by moderation, unless the viewer is the author;
 *  - the post is PUBLIC, or the viewer is the author, or the viewer follows at
 *    least one of the tagged animals.
 * Anonymous viewers only ever see PUBLIC, non-hidden posts.
 * The nearby feed mirrors these rules in SQL (posts.geo.repository.ts).
 */
export function visibleWhere(
  viewerId: string | null,
  hiddenUserIds: string[],
): Prisma.PostWhereInput {
  if (!viewerId)
    return { author: activeAccount, hiddenAt: null, visibility: 'PUBLIC' };
  return {
    author: activeAccount,
    authorId: { notIn: hiddenUserIds },
    AND: [
      { OR: [{ hiddenAt: null }, { authorId: viewerId }] },
      {
        OR: [
          { visibility: 'PUBLIC' },
          { authorId: viewerId },
          { animals: { some: { animal: followedBy(viewerId) } } },
        ],
      },
    ],
  };
}

/**
 * Comments the viewer may see on a post they can already see: not hidden by moderation,
 * not by a user hidden for them (blocked either way) and not by a suspended account.
 */
export function commentVisibleWhere(
  hiddenUserIds: string[],
): Prisma.CommentWhereInput {
  return {
    hiddenAt: null,
    authorId: { notIn: hiddenUserIds },
    author: activeAccount,
  };
}

/** Animals the viewer follows (shared with the following feed). */
export function followedBy(viewerId: string): Prisma.AnimalWhereInput {
  return { followers: { some: { userId: viewerId } } };
}
