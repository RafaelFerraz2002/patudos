import { HttpStatus, Injectable } from '@nestjs/common';
import {
  COMMON_ERROR_CODES,
  type CursorPage,
  MODERATION_ERROR_CODES,
  type PublicUser,
} from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import {
  type CursorQueryDto,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';

/**
 * Blocking is symmetric for visibility: neither side sees the other's posts,
 * comments or follower entries. Feeds/comments call `hiddenUserIds`.
 */
@Injectable()
export class BlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  /** Users to filter out for `userId`: the ones they blocked and the ones who blocked them. */
  async hiddenUserIds(userId: string | null): Promise<string[]> {
    if (!userId) return [];
    const rows = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return rows.map((r) =>
      r.blockerId === userId ? r.blockedId : r.blockerId,
    );
  }

  async isBlockedEitherWay(a: string, b: string): Promise<boolean> {
    const row = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
      select: { blockerId: true },
    });
    return row !== null;
  }

  async block(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) {
      throw new AppError(
        MODERATION_ERROR_CODES.CANNOT_BLOCK_SELF,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Cannot block yourself',
      );
    }
    const target = await this.prisma.user.findUnique({
      where: { id: blockedId },
      select: { id: true },
    });
    if (!target)
      throw new AppError(
        COMMON_ERROR_CODES.NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'User not found',
      );
    await this.prisma.$transaction([
      this.prisma.block.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId } },
        create: { blockerId, blockedId },
        update: {},
      }),
      // Blocking also breaks any follow relationship between the two, in both directions.
      this.prisma.follow.deleteMany({
        where: { userId: blockerId, animal: { ownerId: blockedId } },
      }),
      this.prisma.follow.deleteMany({
        where: { userId: blockedId, animal: { ownerId: blockerId } },
      }),
    ]);
    await this.recountFollowers([blockerId, blockedId]);
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.block.deleteMany({ where: { blockerId, blockedId } });
  }

  async listBlocked(
    blockerId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<PublicUser>> {
    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.block.findMany({
      where: {
        blockerId,
        ...(key
          ? {
              OR: [
                { createdAt: { lt: key.createdAt } },
                { createdAt: key.createdAt, blockedId: { lt: key.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { blockedId: 'desc' }],
      take: query.limit + 1,
      include: { blocked: { select: this.users.publicSelect } },
    });
    return toPage(
      rows.map((r) => ({
        createdAt: r.createdAt,
        id: r.blockedId,
        user: r.blocked,
      })),
      query.limit,
      (r) => this.users.toPublicDto(r.user),
    );
  }

  private async recountFollowers(ownerIds: string[]) {
    await this.prisma.$executeRaw`
      UPDATE "Animal" a SET "followersCount" = (SELECT count(*) FROM "Follow" f WHERE f."animalId" = a.id)
      WHERE a."ownerId"::text = ANY(${ownerIds})`;
  }
}
