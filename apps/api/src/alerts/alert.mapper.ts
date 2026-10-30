import { type Color, type Sex, type Size, type Species } from '@patudos/shared';
import { toBreedDto } from '../animals/animal.mapper.js';
import { type LatLng } from '../common/geo.js';
import { type Prisma } from '../generated/prisma/client.js';
import { type PhotoDto, toPhotoDto } from '../media/photo.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import { type UsersService } from '../users/users.service.js';
import { type AlertDto } from './dto/alert.dto.js';

/** Include every alert read uses so one row (+ its last-seen point) maps to a full DTO. */
export function alertInclude(users: UsersService) {
  return {
    animal: { include: { breed: true } },
    photos: { include: { photo: true }, orderBy: { position: 'asc' } },
    owner: { select: users.publicSelect },
    // "Have it" sightings are private to the owner: counted apart so only they include them.
    sightings: { where: { kind: 'HAVE_IT' }, select: { id: true } },
    _count: {
      select: {
        sightings: { where: { kind: 'SEEN' } },
        // Mirrors GET /alerts/:id/matches (OPEN reports only). Blocks are not applied
        // here, so the count can be slightly higher than the list.
        matches: {
          where: { dismissedAt: null, foundReport: { status: 'OPEN' } },
        },
      },
    },
  } satisfies Prisma.LostAlertInclude;
}

export type AlertRow = Prisma.LostAlertGetPayload<{
  include: ReturnType<typeof alertInclude>;
}>;

/** Matching attributes frozen on the alert at creation (`LostAlert.snapshot`). */
export interface AlertSnapshot {
  species: Species;
  size: Size;
  colors: Color[];
  sex: Sex;
  name: string;
}

export function buildAlertSnapshot(animal: AlertSnapshot): AlertSnapshot {
  return {
    species: animal.species,
    size: animal.size,
    colors: [...animal.colors],
    sex: animal.sex,
    name: animal.name,
  };
}

/** Public web page of the alert. */
export function alertShareUrl(webBaseUrl: string, slug: string): string {
  return `${webBaseUrl.replace(/\/+$/, '')}/a/${slug}`;
}

export interface AlertMapContext {
  users: UsersService;
  storage: StorageService;
  viewerId: string | null;
  /** `lastSeenLocation`, read separately (Prisma cannot read geography columns). */
  lastSeen: LatLng;
  webBaseUrl: string;
  /** Only the nearby list sets it. */
  distanceKm?: number;
}

export function toAlertDto(row: AlertRow, ctx: AlertMapContext): AlertDto {
  const isMine = ctx.viewerId !== null && row.ownerId === ctx.viewerId;
  // The exact last-seen point (often the owner's home) and the reward only help while the
  // animal is missing: once resolved, only the owner keeps them (decision 50).
  const redacted = !isMine && row.status !== 'ACTIVE';
  const { animal } = row;
  const dto: AlertDto = {
    id: row.id,
    publicSlug: row.publicSlug,
    status: row.status,
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastSeenLocation: redacted
      ? null
      : { lat: ctx.lastSeen.lat, lng: ctx.lastSeen.lng },
    description: row.description,
    rewardCents: redacted ? null : row.rewardCents,
    animal: {
      id: animal.id,
      name: animal.name,
      species: animal.species,
      breed: animal.breed ? toBreedDto(animal.breed) : null,
      sex: animal.sex,
      size: animal.size,
      colors: animal.colors,
      distinctiveMarks: animal.distinctiveMarks,
      publicSlug: animal.publicSlug,
    },
    photos: row.photos
      .map((ap) => toPhotoDto(ap.photo, ctx.storage))
      .filter((p): p is PhotoDto => p !== null),
    owner: ctx.users.toPublicDto(row.owner),
    sightingsCount: row._count.sightings + (isMine ? row.sightings.length : 0),
    matchesCount: isMine ? row._count.matches : 0,
    notifiedCount: isMine ? row.notifiedCount : null,
    isMine,
    shareUrl: alertShareUrl(ctx.webBaseUrl, row.publicSlug),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
  if (ctx.distanceKm !== undefined) dto.distanceKm = ctx.distanceKm;
  return dto;
}
