import { type Prisma } from '../generated/prisma/client.js';
import { type PhotoDto, toPhotoDto } from '../media/photo.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import { type OrgRefDto } from '../users/dto/user.dto.js';
import { type UsersService } from '../users/users.service.js';
import { type FoundReportDto } from './dto/found.dto.js';
import { type FoundPoints } from './found.geo.repository.js';

/** Include every found-report read uses so one row (+ its points) maps to a full DTO. */
export function foundInclude(users: UsersService) {
  return {
    photos: { include: { photo: true }, orderBy: { position: 'asc' } },
    reporter: { select: users.publicSelect },
    _count: {
      select: {
        // Mirrors GET /found-reports/:id/matches (ACTIVE alerts only). Blocks are not
        // applied here, so the count can be slightly higher than the list.
        matches: { where: { dismissedAt: null, alert: { status: 'ACTIVE' } } },
      },
    },
  } satisfies Prisma.FoundReportInclude;
}

export type FoundRow = Prisma.FoundReportGetPayload<{
  include: ReturnType<typeof foundInclude>;
}>;

export interface FoundMapContext {
  users: UsersService;
  storage: StorageService;
  viewerId: string | null;
  points: FoundPoints;
  /** Reporter, or entitled matched alert owner (found-visibility.ts exactLocationReportIds). */
  exact: boolean;
  /** Only the nearby list sets it. */
  distanceKm?: number;
}

export function toFoundDto(
  row: FoundRow,
  ctx: FoundMapContext,
): FoundReportDto {
  const isMine = ctx.viewerId !== null && row.reporterId === ctx.viewerId;
  const point = ctx.exact ? ctx.points.exact : ctx.points.public;
  const reporter = ctx.users.toPublicDto(row.reporter);
  const dto: FoundReportDto = {
    id: row.id,
    status: row.status,
    species: row.species,
    size: row.size,
    colors: row.colors,
    sex: row.sex,
    custody: row.custody,
    note: row.note,
    location: { lat: point.lat, lng: point.lng },
    approximate: !ctx.exact,
    foundAt: row.foundAt.toISOString(),
    photos: row.photos
      .map((fp) => toPhotoDto(fp.photo, ctx.storage))
      .filter((p): p is PhotoDto => p !== null),
    reporter,
    heldAt: heldAt(
      row.custody,
      reporter.org,
      row.createdAt,
      row.reporter.organization?.createdAt ?? null,
    ),
    isMine,
    matchesCount: isMine ? row._count.matches : 0,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
  if (ctx.distanceKm !== undefined) dto.distanceKm = ctx.distanceKm;
  return dto;
}

/**
 * "Está em <organização>" (spec §3): the animal is with a public organization — the reporter
 * is one (`org` is only set for those), has it (`WITH_ME`) and filed the report after
 * requesting the organization (a report filed as a private person stays at their home,
 * decision 97). The single rule for `heldAt`; `orgReportsWhere` is the same rule for lists.
 */
export function heldAt(
  custody: FoundRow['custody'],
  reporterOrg: OrgRefDto | null,
  reportCreatedAt: Date,
  orgCreatedAt: Date | null,
): OrgRefDto | null {
  return custody === 'WITH_ME' &&
    orgCreatedAt !== null &&
    reportCreatedAt >= orgCreatedAt
    ? reporterOrg
    : null;
}

/** Reports an organization holds ("Animais recolhidos"): the list form of `heldAt`. */
export function orgReportsWhere(
  reporterId: string,
  orgCreatedAt: Date,
): Prisma.FoundReportWhereInput {
  return {
    reporterId,
    status: 'OPEN',
    custody: 'WITH_ME',
    createdAt: { gte: orgCreatedAt },
  };
}
