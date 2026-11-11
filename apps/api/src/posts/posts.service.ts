import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ANIMAL_ERROR_CODES,
  type CursorPage,
  MEDIA_ERROR_CODES,
  SOCIAL_ERROR_CODES,
} from '@patudos/shared';
import { isUUID } from 'class-validator';
import { AppError } from '../common/errors/app-error.js';
import {
  type CursorQueryDto,
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { type Env } from '../config/env.js';
import { type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PhotoCleanupService } from '../media/photo-cleanup.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import { activeAccount } from '../users/active-account.js';
import { UsersService } from '../users/users.service.js';
import {
  type CreatePostDto,
  type PostDto,
  type PostType,
  type PostVisibility,
  type UpdatePostDto,
} from './dto/post.dto.js';
import { fuzzPostLocation, type LatLng } from '../common/geo.js';
import { postInclude, type PostRow, toPostDto } from './post.mapper.js';
import { visibleWhere } from './post-visibility.js';

export function postNotFound(): AppError {
  return new AppError(
    SOCIAL_ERROR_CODES.POST_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Post not found',
  );
}

@Injectable()
export class PostsService {
  readonly include: ReturnType<typeof postInclude>;
  private readonly fuzzSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly blocks: BlocksService,
    private readonly photoCleanup: PhotoCleanupService,
    config: ConfigService<Env, true>,
  ) {
    this.include = postInclude(users);
    this.fuzzSecret =
      config.get('GEO_FUZZ_SECRET', { infer: true }) ??
      config.get('JWT_ACCESS_SECRET', { infer: true });
  }

  // ---------- reads shared by every controller ----------

  /** Prisma `where` for posts `viewerId` may see (see post-visibility.ts). */
  async visibleFor(viewerId: string | null): Promise<Prisma.PostWhereInput> {
    return visibleWhere(viewerId, await this.blocks.hiddenUserIds(viewerId));
  }

  /** The post if it exists and the viewer may see it; otherwise 404 POST_NOT_FOUND. */
  async findVisibleOrThrow(
    id: string,
    viewerId: string | null,
  ): Promise<PostRow> {
    if (!isUUID(id)) throw postNotFound();
    const row = await this.prisma.post.findFirst({
      where: { id, ...(await this.visibleFor(viewerId)) },
      include: this.include,
    });
    if (!row) throw postNotFound();
    return row;
  }

  /** Maps rows to DTOs with `likedByMe` resolved in one query for the whole page. */
  async toDtos(
    rows: PostRow[],
    viewerId: string | null,
    distances?: Map<string, number>,
  ): Promise<PostDto[]> {
    const liked = new Set<string>();
    if (viewerId && rows.length) {
      const likes = await this.prisma.like.findMany({
        where: { userId: viewerId, postId: { in: rows.map((r) => r.id) } },
        select: { postId: true },
      });
      for (const l of likes) liked.add(l.postId);
    }
    return rows.map((row) =>
      toPostDto(row, {
        users: this.users,
        storage: this.storage,
        likedByMe: liked.has(row.id),
        distanceKm: distances?.get(row.id),
      }),
    );
  }

  /** Cursor page of visible posts matching `extra`, newest first. */
  async page(
    viewerId: string | null,
    query: CursorQueryDto,
    extra: Prisma.PostWhereInput[],
  ): Promise<CursorPage<PostDto>> {
    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.post.findMany({
      where: {
        AND: [await this.visibleFor(viewerId), ...extra, cursorWhere(key)],
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.include,
    });
    const dtos = await this.toDtos(rows, viewerId);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    return toPage(rows, query.limit, (row) => byId.get(row.id)!);
  }

  // ---------- CRUD ----------

  async create(authorId: string, dto: CreatePostDto): Promise<PostDto> {
    const animalIds = await this.checkAnimals(authorId, dto.animalIds);
    const photoIds = await this.checkPhotos(authorId, dto.photoIds);
    const id = await this.prisma.$transaction((tx) =>
      this.insert(tx, {
        authorId,
        caption: dto.caption,
        visibility: dto.visibility,
        animalIds,
        photoIds,
        location: dto.location
          ? this.storedLocation(authorId, dto.location)
          : null,
      }),
    );
    return this.get(id, authorId);
  }

  /**
   * The only point ever stored for a post: deterministic per (author, 500 m cell), so N posts
   * from home store one and the same point and averaging them gives nothing (CODE-01, PLAN §8
   * decision 44). Public so the seed stores its posts the same way.
   */
  storedLocation(authorId: string, location: LatLng): LatLng {
    return fuzzPostLocation(location, authorId, this.fuzzSecret);
  }

  /**
   * PUBLIC REUNION post for a resolved alert: tags the animal and reuses the alert photos
   * (the caller has already checked that the author owns the alert). Pass `tx` to make it
   * part of the caller's transaction. Returns the post id.
   */
  async createReunionPost(
    authorId: string,
    input: {
      alertId: string;
      animalId: string;
      photoIds: string[];
      caption: string;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<string> {
    const data = {
      authorId,
      caption: input.caption,
      visibility: 'PUBLIC' as const,
      type: 'REUNION' as const,
      alertId: input.alertId,
      animalIds: [input.animalId],
      photoIds: input.photoIds,
      location: null,
    };
    return tx
      ? this.insert(tx, data)
      : this.prisma.$transaction((t) => this.insert(t, data));
  }

  /** Inserts a post with its animals and photos and bumps the animals' postsCount. */
  private async insert(
    tx: Prisma.TransactionClient,
    data: {
      authorId: string;
      caption: string;
      visibility: PostVisibility;
      type?: PostType;
      alertId?: string;
      animalIds: string[];
      photoIds: string[];
      /** Already fuzzed. */
      location: LatLng | null;
    },
  ): Promise<string> {
    const post = await tx.post.create({
      data: {
        authorId: data.authorId,
        caption: data.caption,
        visibility: data.visibility,
        type: data.type,
        alertId: data.alertId,
        animals: { create: data.animalIds.map((animalId) => ({ animalId })) },
        photos: {
          create: data.photoIds.map((photoId, position) => ({
            photoId,
            position,
          })),
        },
      },
      select: { id: true },
    });
    if (data.location) {
      // Prisma cannot write the geography column; the point is already fuzzed.
      await tx.$executeRaw`
        UPDATE "Post"
        SET location = ST_SetSRID(ST_MakePoint(${data.location.lng}::float8, ${data.location.lat}::float8), 4326)::geography
        WHERE id = ${post.id}::uuid`;
    }
    await tx.animal.updateMany({
      where: { id: { in: data.animalIds } },
      data: { postsCount: { increment: 1 } },
    });
    return post.id;
  }

  async get(id: string, viewerId: string | null): Promise<PostDto> {
    const row = await this.findVisibleOrThrow(id, viewerId);
    const [dto] = await this.toDtos([row], viewerId);
    return dto!;
  }

  async update(
    authorId: string,
    id: string,
    dto: UpdatePostDto,
  ): Promise<PostDto> {
    await this.findOwnOrThrow(id, authorId);
    const row = await this.prisma.post.update({
      where: { id },
      data: { caption: dto.caption, visibility: dto.visibility },
      include: this.include,
    });
    const [out] = await this.toDtos([row], authorId);
    return out!;
  }

  async remove(authorId: string, id: string): Promise<void> {
    await this.findOwnOrThrow(id, authorId);
    const photoIds = await this.prisma.$transaction(async (tx) => {
      const tagged = await tx.postAnimal.findMany({
        where: { postId: id },
        select: { animalId: true },
      });
      const photos = await tx.postPhoto.findMany({
        where: { postId: id },
        select: { photoId: true },
      });
      const ids = photos.map((p) => p.photoId);
      // A post hidden by moderation already left postsCount (reports.service#hideTarget).
      // The conditional delete re-checks hiddenAt under the row lock, so a hide racing with
      // this delete cannot make both decrement.
      const { count: visible } = await tx.post.deleteMany({
        where: { id, hiddenAt: null },
      });
      if (!visible) {
        await tx.post.deleteMany({ where: { id } });
        return ids;
      }
      if (tagged.length)
        await tx.animal.updateMany({
          where: {
            id: { in: tagged.map((t) => t.animalId) },
            postsCount: { gt: 0 },
          },
          data: { postsCount: { decrement: 1 } },
        });
      return ids;
    });
    await this.photoCleanup.deleteIfUnreferenced(photoIds);
  }

  // ---------- likes ----------

  async like(userId: string, postId: string): Promise<void> {
    await this.findVisibleOrThrow(postId, userId);
    await this.prisma.$transaction(async (tx) => {
      // ON CONFLICT DO NOTHING: a double tap (two parallel requests) is idempotent instead of
      // a P2002 500, and only the request that inserted the row bumps the counter.
      const { count } = await tx.like.createMany({
        data: [{ userId, postId }],
        skipDuplicates: true,
      });
      if (count === 0) return;
      await tx.post.update({
        where: { id: postId },
        data: { likesCount: { increment: 1 } },
      });
    });
  }

  async unlike(userId: string, postId: string): Promise<void> {
    await this.findVisibleOrThrow(postId, userId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.like.deleteMany({ where: { userId, postId } });
      if (count > 0)
        await tx.post.update({
          where: { id: postId },
          data: { likesCount: { decrement: count } },
        });
    });
  }

  // ---------- animal grid ----------

  async listForAnimal(
    viewerId: string | null,
    animalId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<PostDto>> {
    // A suspended owner's animal is a 404, like its profile (AnimalsService#getForViewer).
    const animal = isUUID(animalId)
      ? await this.prisma.animal.findFirst({
          where: { id: animalId, owner: activeAccount },
          select: { id: true },
        })
      : null;
    if (!animal)
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Animal not found',
      );
    return this.page(viewerId, query, [{ animals: { some: { animalId } } }]);
  }

  // ---------- helpers ----------

  /** Non-authors get the same 404 as for unknown posts. */
  private async findOwnOrThrow(id: string, authorId: string): Promise<void> {
    const row = isUUID(id)
      ? await this.prisma.post.findFirst({
          where: { id, authorId },
          select: { id: true },
        })
      : null;
    if (!row) throw postNotFound();
  }

  /** Dedupes and requires every animal to belong to the caller (unknown and foreign look the same). */
  private async checkAnimals(
    ownerId: string,
    animalIds: string[],
  ): Promise<string[]> {
    const unique = [...new Set(animalIds)];
    const owned = await this.prisma.animal.findMany({
      where: { id: { in: unique }, ownerId },
      select: { id: true },
    });
    if (owned.length !== unique.length) {
      const ok = new Set(owned.map((a) => a.id));
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Animal not found',
        { animalIds: unique.filter((id) => !ok.has(id)) },
      );
    }
    return unique;
  }

  /** Dedupes (keeping order) and requires READY photos owned by the caller. */
  private async checkPhotos(
    ownerId: string,
    photoIds: string[],
  ): Promise<string[]> {
    const unique = [...new Set(photoIds)];
    const found = await this.prisma.photo.findMany({
      where: { id: { in: unique }, ownerId, status: 'READY' },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      const ok = new Set(found.map((p) => p.id));
      throw new AppError(
        MEDIA_ERROR_CODES.PHOTO_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Photo not found',
        { photoIds: unique.filter((id) => !ok.has(id)) },
      );
    }
    return unique;
  }
}
