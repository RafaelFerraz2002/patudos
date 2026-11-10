import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ANIMAL_ERROR_CODES,
  type CursorPage,
  type PublicUser,
  SOCIAL_ERROR_CODES,
} from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import {
  type CursorQueryDto,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { activeAccount } from '../users/active-account.js';
import { UsersService } from '../users/users.service.js';

/** Following targets animals, not people. Counters live on Animal.followersCount. */
@Injectable()
export class FollowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly blocks: BlocksService,
  ) {}

  async follow(userId: string, animalId: string): Promise<void> {
    // A suspended owner's animal is a 404, like its profile.
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, owner: activeAccount },
      select: { ownerId: true },
    });
    if (!animal)
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Animal not found',
      );
    if (animal.ownerId === userId) {
      throw new AppError(
        SOCIAL_ERROR_CODES.CANNOT_FOLLOW_OWN_ANIMAL,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'You already own this animal',
      );
    }
    if (await this.blocks.isBlockedEitherWay(userId, animal.ownerId)) {
      throw new AppError(
        SOCIAL_ERROR_CODES.USER_BLOCKED,
        HttpStatus.FORBIDDEN,
        'Blocked',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // ON CONFLICT DO NOTHING: parallel follows are idempotent instead of a P2002 500, and
      // only the request that inserted the row bumps the counter.
      const { count } = await tx.follow.createMany({
        data: [{ userId, animalId }],
        skipDuplicates: true,
      });
      if (count === 0) return;
      await tx.animal.update({
        where: { id: animalId },
        data: { followersCount: { increment: 1 } },
      });
    });
  }

  async unfollow(userId: string, animalId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.follow.deleteMany({
        where: { userId, animalId },
      });
      if (count > 0)
        await tx.animal.update({
          where: { id: animalId },
          data: { followersCount: { decrement: count } },
        });
    });
  }

  async isFollowing(userId: string | null, animalId: string): Promise<boolean> {
    if (!userId) return false;
    const row = await this.prisma.follow.findUnique({
      where: { userId_animalId: { userId, animalId } },
      select: { userId: true },
    });
    return row !== null;
  }

  async followers(
    viewerId: string | null,
    animalId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<PublicUser>> {
    const exists = await this.prisma.animal.findFirst({
      where: { id: animalId, owner: activeAccount },
      select: { id: true },
    });
    if (!exists)
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Animal not found',
      );
    const hidden = await this.blocks.hiddenUserIds(viewerId);
    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.follow.findMany({
      where: {
        animalId,
        userId: { notIn: hidden },
        user: activeAccount,
        ...(key
          ? {
              OR: [
                { createdAt: { lt: key.createdAt } },
                { createdAt: key.createdAt, userId: { lt: key.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { userId: 'desc' }],
      take: query.limit + 1,
      include: { user: { select: this.users.publicSelect } },
    });
    return toPage(
      rows.map((r) => ({ createdAt: r.createdAt, id: r.userId, user: r.user })),
      query.limit,
      (r) => this.users.toPublicDto(r.user),
    );
  }
}
