import { type LatLng } from '../common/geo.js';
import { type Prisma } from '../generated/prisma/client.js';
import { toPhotoDto } from '../media/photo.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import { type UsersService } from '../users/users.service.js';
import { type SightingDto } from './dto/sighting.dto.js';

export function sightingInclude(users: UsersService) {
  return {
    reporter: { select: users.publicSelect },
    photo: true,
  } satisfies Prisma.SightingInclude;
}

export type SightingRow = Prisma.SightingGetPayload<{
  include: ReturnType<typeof sightingInclude>;
}>;

/** Both stored points of a sighting (read with SQL: geography columns). */
export interface SightingPoints {
  exact: LatLng;
  public: LatLng;
}

export interface SightingMapContext {
  users: UsersService;
  storage: StorageService;
  /** The viewer owns the alert: exact point + contact phone. */
  isOwner: boolean;
  points: SightingPoints;
}

export function toSightingDto(
  row: SightingRow,
  ctx: SightingMapContext,
): SightingDto {
  const point = ctx.isOwner ? ctx.points.exact : ctx.points.public;
  const dto: SightingDto = {
    id: row.id,
    alertId: row.alertId,
    kind: row.kind,
    seenAt: row.seenAt.toISOString(),
    location: { lat: point.lat, lng: point.lng },
    approximate: !ctx.isOwner,
    locationProvided: row.locationProvided,
    note: row.note,
    photo: row.photo ? toPhotoDto(row.photo, ctx.storage) : null,
    reporter: row.reporter ? ctx.users.toPublicDto(row.reporter) : null,
    createdAt: row.createdAt.toISOString(),
  };
  if (ctx.isOwner) dto.contactPhone = row.contactPhone;
  return dto;
}
