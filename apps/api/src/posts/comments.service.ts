import { HttpStatus, Injectable } from '@nestjs/common';
import { type CursorPage, SOCIAL_ERROR_CODES } from '@patudos/shared';
import { isUUID } from 'class-validator';
import { AppError } from '../common/errors/app-error.js';
import {
  type CursorQueryDto,
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { UsersService } from '../users/users.service.js';
import { type CommentDto, type CreateCommentDto } from './dto/post.dto.js';
import { commentInclude, toCommentDto } from './post.mapper.js';
import { commentVisibleWhere } from './post-visibility.js';
import { PostsService } from './posts.service.js';

@Injectable()
export class CommentsService {
  private readonly include: ReturnType<typeof commentInclude>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly blocks: BlocksService,
    private readonly posts: PostsService,
  ) {
    this.include = commentInclude(users);
  }

  /** Comments on a post the viewer can see, minus hidden ones and those by hidden or suspended users. */
  async list(
    viewerId: string | null,
    postId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<CommentDto>> {
    await this.posts.findVisibleOrThrow(postId, viewerId);
    const hidden = await this.blocks.hiddenUserIds(viewerId);
    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.comment.findMany({
      where: {
        postId,
        ...commentVisibleWhere(hidden),
        ...cursorWhere(key),
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.include,
    });
    return toPage(rows, query.limit, (row) => toCommentDto(row, this.users));
  }

  async create(
    authorId: string,
    postId: string,
    dto: CreateCommentDto,
  ): Promise<CommentDto> {
    await this.posts.findVisibleOrThrow(postId, authorId);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.comment.create({
        data: { postId, authorId, body: dto.body },
        include: this.include,
      });
      await tx.post.update({
        where: { id: postId },
        data: { commentsCount: { increment: 1 } },
      });
      return created;
    });
    return toCommentDto(row, this.users);
  }

  /** The comment's author or the post's author may delete; everyone else gets 404. */
  async remove(userId: string, commentId: string): Promise<void> {
    const row = isUUID(commentId)
      ? await this.prisma.comment.findFirst({
          where: {
            id: commentId,
            OR: [{ authorId: userId }, { post: { authorId: userId } }],
          },
          select: { id: true, postId: true },
        })
      : null;
    if (!row) {
      throw new AppError(
        SOCIAL_ERROR_CODES.COMMENT_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Comment not found',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // A comment hidden by moderation already left commentsCount; the conditional delete
      // re-checks hiddenAt under the row lock (same reasoning as PostsService#remove).
      const { count: visible } = await tx.comment.deleteMany({
        where: { id: row.id, hiddenAt: null },
      });
      if (!visible) {
        await tx.comment.deleteMany({ where: { id: row.id } });
        return;
      }
      await tx.post.updateMany({
        where: { id: row.postId, commentsCount: { gt: 0 } },
        data: { commentsCount: { decrement: 1 } },
      });
    });
  }
}
