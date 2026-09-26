import { type Prisma } from '../generated/prisma/client.js';
import { type PhotoDto, toPhotoDto } from '../media/photo.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import { type UsersService } from '../users/users.service.js';
import {
  type AnimalSummaryDto,
  type CommentDto,
  type PostDto,
} from './dto/post.dto.js';

const photoSelect = { id: true, status: true, variants: true } as const;

/** Include every post read uses so one row maps to a full DTO (author, animals, photos). */
export function postInclude(users: UsersService) {
  return {
    author: { select: users.publicSelect },
    animals: {
      orderBy: { animalId: 'asc' },
      select: {
        animal: {
          select: {
            id: true,
            name: true,
            species: true,
            publicSlug: true,
            photos: {
              orderBy: { position: 'asc' },
              take: 1,
              select: { photo: { select: photoSelect } },
            },
          },
        },
      },
    },
    photos: {
      orderBy: { position: 'asc' },
      select: { photo: { select: photoSelect } },
    },
  } satisfies Prisma.PostInclude;
}

export type PostRow = Prisma.PostGetPayload<{
  include: ReturnType<typeof postInclude>;
}>;

export function commentInclude(users: UsersService) {
  return {
    author: { select: users.publicSelect },
  } satisfies Prisma.CommentInclude;
}

export type CommentRow = Prisma.CommentGetPayload<{
  include: ReturnType<typeof commentInclude>;
}>;

export interface PostMapContext {
  users: UsersService;
  storage: StorageService;
  likedByMe: boolean;
  /** Only the nearby feed sets it; omitted everywhere else. */
  distanceKm?: number;
}

export function toAnimalSummary(
  animal: PostRow['animals'][number]['animal'],
  storage: StorageService,
): AnimalSummaryDto {
  const first = animal.photos[0]?.photo;
  const dto = first ? toPhotoDto(first, storage) : null;
  return {
    id: animal.id,
    name: animal.name,
    species: animal.species,
    publicSlug: animal.publicSlug,
    thumb: dto ? dto.thumb : null,
  };
}

export function toPostDto(row: PostRow, ctx: PostMapContext): PostDto {
  const dto: PostDto = {
    id: row.id,
    type: row.type,
    caption: row.caption,
    visibility: row.visibility,
    author: ctx.users.toPublicDto(row.author),
    animals: row.animals.map((pa) => toAnimalSummary(pa.animal, ctx.storage)),
    photos: row.photos
      .map((pp) => toPhotoDto(pp.photo, ctx.storage))
      .filter((p): p is PhotoDto => p !== null),
    likesCount: row.likesCount,
    commentsCount: row.commentsCount,
    likedByMe: ctx.likedByMe,
    createdAt: row.createdAt.toISOString(),
  };
  if (ctx.distanceKm !== undefined) dto.distanceKm = ctx.distanceKm;
  return dto;
}

export function toCommentDto(row: CommentRow, users: UsersService): CommentDto {
  return {
    id: row.id,
    postId: row.postId,
    author: users.toPublicDto(row.author),
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}
