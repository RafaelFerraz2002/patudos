import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ANIMAL_ERROR_CODES,
  ANIMAL_MAX_PHOTOS,
  MEDIA_ERROR_CODES,
  type Species,
} from '@patudos/shared';
import { isUUID } from 'class-validator';
import { activeAlertVisibleTo } from '../alerts/alert-visibility.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PhotoCleanupService } from '../media/photo-cleanup.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import { FollowsService } from './follows.service.js';
import { activeAccount } from '../users/active-account.js';
import { UsersService } from '../users/users.service.js';
import { makePublicSlug, makeQrToken } from './animal-ids.js';
import {
  animalInclude,
  type AnimalRow,
  parseBirthDate,
  toOwnerAnimalDto,
  toPublicAnimalDto,
} from './animal.mapper.js';
import {
  type CreateAnimalDto,
  type OwnerAnimalDto,
  type PublicAnimalDto,
  type UpdateAnimalDto,
} from './dto/animal.dto.js';

/** Unique-constraint retries when a generated slug/token collides. */
const ID_ATTEMPTS = 2;

type AnimalLookup = {
  id: string;
  ownerId?: string;
  owner?: Prisma.UserWhereInput;
};

@Injectable()
export class AnimalsService {
  /** Include every animal read uses (also for modules that read animals themselves, e.g. qr). */
  readonly include: ReturnType<typeof animalInclude>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly follows: FollowsService,
    private readonly blocks: BlocksService,
    private readonly photoCleanup: PhotoCleanupService,
  ) {
    this.include = animalInclude(users);
  }

  toOwnerDto(row: AnimalRow): OwnerAnimalDto {
    return toOwnerAnimalDto(row, this.users, this.storage);
  }

  toPublicDto(row: AnimalRow, followedByMe = false): PublicAnimalDto {
    return toPublicAnimalDto(row, this.users, this.storage, followedByMe);
  }

  async create(ownerId: string, dto: CreateAnimalDto): Promise<OwnerAnimalDto> {
    await this.assertBreed(dto.breedId ?? null, dto.species);
    const photoIds = await this.checkPhotos(ownerId, dto.photoIds ?? []);

    for (let attempt = 1; ; attempt++) {
      try {
        const row = await this.prisma.animal.create({
          data: {
            ownerId,
            name: dto.name,
            species: dto.species,
            breedId: dto.breedId ?? null,
            sex: dto.sex,
            birthDate: dto.birthDate ? parseBirthDate(dto.birthDate) : null,
            birthPrecision: dto.birthPrecision ?? null,
            size: dto.size,
            colors: dto.colors,
            distinctiveMarks: dto.distinctiveMarks ?? null,
            neutered: dto.neutered ?? null,
            microchip: dto.microchip ?? null,
            publicSlug: makePublicSlug(dto.name),
            qrToken: makeQrToken(),
            photos: { create: toPhotoRows(photoIds) },
          },
          include: this.include,
        });
        return this.toOwnerDto(row);
      } catch (err) {
        if (attempt < ID_ATTEMPTS && uniqueViolation(err) !== null) continue;
        throw err;
      }
    }
  }

  /**
   * Owner view for the owner, public view for everyone else (or anonymous). A suspended
   * owner's animal is a 404 (the owner never asks: a suspended account cannot sign in).
   */
  async getForViewer(
    id: string,
    viewerId: string | null,
  ): Promise<PublicAnimalDto | OwnerAnimalDto> {
    const row = await this.findOrThrow({ id, owner: activeAccount });
    if (row.ownerId === viewerId) return this.toOwnerDto(row);
    const [followedByMe, hidden] = await Promise.all([
      this.follows.isFollowing(viewerId, id),
      this.blocks.hiddenUserIds(viewerId),
    ]);
    const dto = this.toPublicDto(row, followedByMe);
    // Blocked either way with the owner: the alert itself is a 404 for this viewer.
    return activeAlertVisibleTo(row.ownerId, viewerId, hidden)
      ? dto
      : { ...dto, activeAlert: null };
  }

  async listMine(ownerId: string): Promise<OwnerAnimalDto[]> {
    const rows = await this.prisma.animal.findMany({
      where: { ownerId },
      include: this.include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => this.toOwnerDto(row));
  }

  async update(
    ownerId: string,
    id: string,
    dto: UpdateAnimalDto,
  ): Promise<OwnerAnimalDto> {
    const current = await this.findOrThrow({ id, ownerId });

    const species = dto.species ?? current.species;
    const breedId = dto.breedId === undefined ? current.breedId : dto.breedId;
    if (dto.species !== undefined || dto.breedId !== undefined) {
      await this.assertBreed(breedId, species);
    }
    const photoIds =
      dto.photoIds === undefined
        ? undefined
        : await this.checkPhotos(ownerId, dto.photoIds);

    const data: Prisma.AnimalUncheckedUpdateInput = {
      name: dto.name,
      species: dto.species,
      breedId,
      sex: dto.sex,
      birthDate:
        dto.birthDate === undefined
          ? undefined
          : dto.birthDate === null
            ? null
            : parseBirthDate(dto.birthDate),
      birthPrecision: dto.birthPrecision,
      size: dto.size,
      colors: dto.colors,
      distinctiveMarks: dto.distinctiveMarks,
      neutered: dto.neutered,
      microchip: dto.microchip,
    };

    let previous: string[] = [];
    const row = await this.prisma.$transaction(async (tx) => {
      if (photoIds) {
        const rows = await tx.animalPhoto.findMany({
          where: { animalId: id },
          select: { photoId: true },
        });
        previous = rows.map((r) => r.photoId);
        await tx.animalPhoto.deleteMany({ where: { animalId: id } });
      }
      return tx.animal.update({
        where: { id },
        data: photoIds
          ? { ...data, photos: { create: toPhotoRows(photoIds) } }
          : data,
        include: this.include,
      });
    });
    if (photoIds) {
      const kept = new Set(photoIds);
      await this.photoCleanup.deleteIfUnreferenced(
        previous.filter((p) => !kept.has(p)),
      );
    }
    return this.toOwnerDto(row);
  }

  async setPhotos(
    ownerId: string,
    id: string,
    photoIds: string[],
  ): Promise<OwnerAnimalDto> {
    return this.update(ownerId, id, { photoIds });
  }

  /**
   * Deletes the animal and, by cascade, its alerts (with their sightings, matches and QR
   * scans). Refused with 422 ANIMAL_HAS_ACTIVE_ALERT while it has an ACTIVE alert: that would
   * silently drop "have it" phones not read yet and break the posters already on the walls —
   * the owner resolves or cancels the alert first.
   */
  async remove(ownerId: string, id: string): Promise<void> {
    await this.findOrThrow({ id, ownerId }, { id: true });
    const active = await this.prisma.lostAlert.findFirst({
      where: { animalId: id, status: 'ACTIVE' },
      select: { id: true },
    });
    if (active) {
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_HAS_ACTIVE_ALERT,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Resolve or cancel the active alert before deleting the animal',
        { alertId: active.id },
      );
    }
    // Photos the deletion unlinks, collected before the cascade removes the links: the
    // animal's own, its alerts' and the sightings' on those alerts (any reporter).
    const [own, alertPhotos, sightingPhotos] = await Promise.all([
      this.prisma.animalPhoto.findMany({
        where: { animalId: id },
        select: { photoId: true },
      }),
      this.prisma.alertPhoto.findMany({
        where: { alert: { animalId: id } },
        select: { photoId: true },
      }),
      this.prisma.sighting.findMany({
        where: { alert: { animalId: id }, photoId: { not: null } },
        select: { photoId: true },
      }),
    ]);
    const candidates = [...own, ...alertPhotos, ...sightingPhotos].flatMap(
      (r) => (r.photoId ? [r.photoId] : []),
    );
    await this.prisma.$transaction([
      // Health reminders name the animal and its entries; without it they would point at a 404.
      this.prisma.$executeRaw`
        DELETE FROM "Notification"
        WHERE type = 'HEALTH_REMINDER' AND "userId" = ${ownerId}::uuid
          AND payload->>'animalId' = ${id}`,
      this.prisma.animal.delete({ where: { id } }),
    ]);
    await this.photoCleanup.deleteIfUnreferenced(candidates);
  }

  /** The caller's animal; anyone else's (or an unknown id) is 404 ANIMAL_NOT_FOUND. */
  findOwnedOrThrow(id: string, ownerId: string): Promise<AnimalRow> {
    return this.findOrThrow({ id, ownerId });
  }

  /** Like findOwnedOrThrow, without loading the animal (owner-only sub-resources). */
  async assertOwned(id: string, ownerId: string): Promise<void> {
    await this.findOrThrow({ id, ownerId }, { id: true });
  }

  // ---------- helpers ----------

  private async findOrThrow(where: AnimalLookup): Promise<AnimalRow>;
  private async findOrThrow(
    where: AnimalLookup,
    select: { id: true },
  ): Promise<{ id: string }>;
  private async findOrThrow(
    where: AnimalLookup,
    select?: { id: true },
  ): Promise<AnimalRow | { id: string }> {
    // A malformed id is simply "not found"; never reveal whether an animal exists to non-owners.
    const row = isUUID(where.id)
      ? select
        ? await this.prisma.animal.findFirst({ where, select })
        : await this.prisma.animal.findFirst({ where, include: this.include })
      : null;
    if (!row) {
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Animal not found',
      );
    }
    return row;
  }

  private async assertBreed(
    breedId: number | null,
    species: Species,
  ): Promise<void> {
    if (breedId === null) return;
    const breed = await this.prisma.breed.findUnique({
      where: { id: breedId },
      select: { species: true },
    });
    if (!breed) {
      throw new AppError(
        ANIMAL_ERROR_CODES.BREED_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Breed not found',
      );
    }
    if (breed.species !== species) {
      throw new AppError(
        ANIMAL_ERROR_CODES.BREED_SPECIES_MISMATCH,
        HttpStatus.UNPROCESSABLE_ENTITY,
        `Breed belongs to species ${breed.species}, not ${species}`,
        { breedId, breedSpecies: breed.species, species },
      );
    }
  }

  /** Dedupes (keeping order), enforces the limit and requires READY photos owned by the caller. */
  private async checkPhotos(
    ownerId: string,
    photoIds: string[],
  ): Promise<string[]> {
    const unique = [...new Set(photoIds)];
    if (unique.length > ANIMAL_MAX_PHOTOS) {
      throw new AppError(
        ANIMAL_ERROR_CODES.TOO_MANY_PHOTOS,
        HttpStatus.UNPROCESSABLE_ENTITY,
        `An animal can have at most ${ANIMAL_MAX_PHOTOS} photos`,
        { max: ANIMAL_MAX_PHOTOS, received: unique.length },
      );
    }
    if (unique.length === 0) return unique;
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

function toPhotoRows(photoIds: string[]) {
  return photoIds.map((photoId, position) => ({ photoId, position }));
}
