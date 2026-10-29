import { type Prisma } from '../generated/prisma/client.js';
import { type PhotoDto, toPhotoDto } from '../media/photo.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import { type UsersService } from '../users/users.service.js';
import {
  type BreedDto,
  type OwnerAnimalDto,
  type PublicAnimalDto,
} from './dto/animal.dto.js';

/** Include every animal read uses so a single row maps to a full DTO. */
export function animalInclude(users: UsersService) {
  return {
    breed: true,
    photos: { include: { photo: true }, orderBy: { position: 'asc' } },
    owner: { select: users.publicSelect },
    // At most one ACTIVE alert per animal (partial unique index).
    alerts: {
      where: { status: 'ACTIVE' },
      select: { id: true, publicSlug: true, lastSeenAt: true },
      take: 1,
    },
  } satisfies Prisma.AnimalInclude;
}

export type AnimalRow = Prisma.AnimalGetPayload<{
  include: ReturnType<typeof animalInclude>;
}>;

/** `@db.Date` columns come back as UTC midnight; send only the calendar date. */
export function formatBirthDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** YYYY-MM-DD → Date at UTC midnight (what Prisma stores in a `date` column). */
export function parseBirthDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function toBreedDto(breed: {
  id: number;
  species: BreedDto['species'];
  namePt: string;
  nameEn: string;
}): BreedDto {
  return {
    id: breed.id,
    species: breed.species,
    namePt: breed.namePt,
    nameEn: breed.nameEn,
  };
}

export function toPublicAnimalDto(
  row: AnimalRow,
  users: UsersService,
  storage: StorageService,
  followedByMe = false,
): PublicAnimalDto {
  return {
    id: row.id,
    name: row.name,
    species: row.species,
    breed: row.breed ? toBreedDto(row.breed) : null,
    sex: row.sex,
    birthDate: formatBirthDate(row.birthDate),
    birthPrecision: row.birthPrecision,
    size: row.size,
    colors: row.colors,
    distinctiveMarks: row.distinctiveMarks,
    neutered: row.neutered,
    publicSlug: row.publicSlug,
    photos: row.photos
      .map((ap) => toPhotoDto(ap.photo, storage))
      .filter((p): p is PhotoDto => p !== null),
    owner: users.toPublicDto(row.owner),
    followersCount: row.followersCount,
    postsCount: row.postsCount,
    followedByMe,
    activeAlert: row.alerts[0]
      ? {
          id: row.alerts[0].id,
          publicSlug: row.alerts[0].publicSlug,
          lastSeenAt: row.alerts[0].lastSeenAt.toISOString(),
        }
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toOwnerAnimalDto(
  row: AnimalRow,
  users: UsersService,
  storage: StorageService,
): OwnerAnimalDto {
  return {
    ...toPublicAnimalDto(row, users, storage),
    microchip: row.microchip,
    qrToken: row.qrToken,
  };
}
