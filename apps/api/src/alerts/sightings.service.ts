import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ALERT_ERROR_CODES,
  type CursorPage,
  MEDIA_ERROR_CODES,
  type SightingKind,
  sightingSeenAtError,
} from '@patudos/shared';
import { afterResponse } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { fuzzLatLng, type LatLng } from '../common/geo.js';
import {
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UsersService } from '../users/users.service.js';
import { AlertsGeoRepository } from './alerts.geo.repository.js';
import { AlertsService } from './alerts.service.js';
import {
  type CreateSightingDto,
  type SightingDto,
  type SightingsQueryDto,
} from './dto/sighting.dto.js';
import {
  sightingInclude,
  type SightingRow,
  toSightingDto,
} from './sighting.mapper.js';

/** Most sightings `order=seenAt` (the trail, unpaginated) returns: the latest ones. */
export const SIGHTING_TRAIL_MAX = 500;

export interface CreateSightingOptions {
  kind: SightingKind;
  /** HAVE_IT from the web: private, only the alert owner sees it. */
  contactPhone?: string | null;
  /** Anonymous (web) sightings: hash of the client IP. */
  ipHash?: string | null;
  idemKey?: string | null;
  /**
   * Store this as the public point instead of fuzzing `dto.location` — only for a point that
   * is already public (the web "have it" form without a location uses the alert's
   * last-seen point).
   */
  publicLocation?: LatLng;
  /**
   * false: the finder gave no location and `dto.location` is the alert's last-seen point
   * (a placeholder the trail and the map skip). Default true.
   */
  locationProvided?: boolean;
  /**
   * No SIGHTING/HAVE_IT notification: the caller notifies the owner itself (a QR find sends
   * one QR_SCAN push, not two).
   */
  skipNotify?: boolean;
}

@Injectable()
export class SightingsService {
  private readonly include: ReturnType<typeof sightingInclude>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly blocks: BlocksService,
    private readonly alerts: AlertsService,
    private readonly notifications: NotificationsService,
    private readonly geo: AlertsGeoRepository,
  ) {
    this.include = sightingInclude(users);
  }

  /**
   * "Vi este animal" on someone else's ACTIVE alert. Stores the exact point plus a fuzzed
   * public copy and notifies the owner after the response. With an Idempotency-Key a replay
   * returns the first sighting (`created: false`). `reporterId` null = anonymous (web).
   */
  async create(
    alertId: string,
    reporterId: string | null,
    dto: CreateSightingDto,
    opts: CreateSightingOptions,
  ): Promise<{ sighting: SightingDto; created: boolean }> {
    // Replays first: an outbox retry after the alert was resolved still gets its sighting.
    const idemKey = opts.idemKey ?? null;
    if (idemKey) {
      const existing = await this.findByRequestId(alertId, reporterId, idemKey);
      if (existing) return { sighting: existing, created: false };
    }

    const alert = await this.alerts.assertActiveVisible(alertId, reporterId);
    if (reporterId && alert.ownerId === reporterId) {
      throw new AppError(
        ALERT_ERROR_CODES.CANNOT_SIGHT_OWN_ALERT,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'You cannot report a sighting on your own alert',
      );
    }
    // A sighting dated in the future or long before the loss would stay the last point of
    // the owner's trail and of the map forever (the `since` filter never drops it).
    const seenAtError = sightingSeenAtError(dto.seenAt, alert.lastSeenAt);
    if (seenAtError === 'SEEN_AT_IN_FUTURE') {
      throw new AppError(
        ALERT_ERROR_CODES.SEEN_AT_IN_FUTURE,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'seenAt cannot be in the future',
      );
    }
    if (seenAtError === 'SEEN_AT_BEFORE_LOSS') {
      throw new AppError(
        ALERT_ERROR_CODES.SEEN_AT_BEFORE_LOSS,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'seenAt cannot be more than 7 days before the animal went missing',
      );
    }
    if (dto.photoId) await this.checkPhoto(reporterId, dto.photoId);

    let id: string;
    try {
      id = await this.prisma.$transaction(async (tx) => {
        const row = await tx.sighting.create({
          data: {
            alertId,
            reporterId,
            kind: opts.kind,
            seenAt: new Date(dto.seenAt),
            note: dto.note || null,
            photoId: dto.photoId ?? null,
            contactPhone: opts.contactPhone ?? null,
            ipHash: opts.ipHash ?? null,
            locationProvided: opts.locationProvided ?? true,
            clientRequestId: idemKey,
          },
          select: { id: true },
        });
        await this.geo.setSightingPoints(tx, row.id, {
          exact: dto.location,
          public: opts.publicLocation ?? fuzzLatLng(dto.location),
        });
        return row.id;
      });
    } catch (err) {
      if (idemKey && uniqueViolation(err)?.includes('clientRequestId')) {
        const existing = await this.findByRequestId(
          alertId,
          reporterId,
          idemKey,
        );
        if (existing) return { sighting: existing, created: false };
      }
      throw err;
    }

    const row = await this.prisma.sighting.findUniqueOrThrow({
      where: { id },
      include: this.include,
    });
    const [sighting] = await this.toDtos([row], false);
    if (!opts.skipNotify) {
      afterResponse('sighting-created', () =>
        this.notifications.notifyUser(
          alert.ownerId,
          opts.kind === 'HAVE_IT' ? 'HAVE_IT' : 'SIGHTING',
          { alertId, sightingId: id, animalName: alert.animal.name },
        ),
      );
    }
    return { sighting: sighting!, created: true };
  }

  /**
   * Sightings of an alert the viewer may see. `order=createdAt`: newest first, cursor
   * paginated. `order=seenAt`: the latest SIGHTING_TRAIL_MAX by seenAt, oldest first (the
   * owner's trail ends where the animal was seen last), one page.
   * Only the alert owner gets exact points and contact phones.
   */
  async list(
    alertId: string,
    viewerId: string | null,
    query: SightingsQueryDto,
  ): Promise<CursorPage<SightingDto>> {
    const alert = await this.alerts.findVisibleOrThrow(alertId, viewerId);
    const isOwner = alert.ownerId === viewerId;
    const hidden = await this.blocks.hiddenUserIds(viewerId);
    const where: Prisma.SightingWhereInput = {
      alertId,
      // "Have it" sightings (free-text note, contact phone) are private to the owner.
      ...(isOwner ? {} : { kind: 'SEEN' as const }),
      ...(hidden.length
        ? { OR: [{ reporterId: null }, { reporterId: { notIn: hidden } }] }
        : {}),
    };

    if (query.order === 'seenAt') {
      const rows = await this.prisma.sighting.findMany({
        where,
        orderBy: [{ seenAt: 'desc' }, { id: 'desc' }],
        take: SIGHTING_TRAIL_MAX,
        include: this.include,
      });
      rows.reverse();
      return { items: await this.toDtos(rows, isOwner), nextCursor: null };
    }

    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.sighting.findMany({
      where: { AND: [where, cursorWhere(key)] },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.include,
    });
    const dtos = await this.toDtos(rows.slice(0, query.limit), isOwner);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    const page = toPage(rows, query.limit, (row) => byId.get(row.id));
    return {
      items: page.items.filter((d): d is SightingDto => d !== undefined),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * The newest `take` SEEN sightings of an alert the caller already resolved (the public
   * page: anonymous, so approximate points; "have it" sightings are owner-only).
   */
  async latestPublic(alertId: string, take: number): Promise<SightingDto[]> {
    const rows = await this.prisma.sighting.findMany({
      where: { alertId, kind: 'SEEN' },
      orderBy: [...cursorOrderBy],
      take,
      include: this.include,
    });
    return this.toDtos(rows, false);
  }

  // ---------- helpers ----------

  /** Rows without stored points (never written by the API) are skipped. */
  private async toDtos(
    rows: SightingRow[],
    isOwner: boolean,
  ): Promise<SightingDto[]> {
    const points = await this.geo.readSightingPoints(rows.map((r) => r.id));
    return rows.flatMap((row) => {
      const p = points.get(row.id);
      return p
        ? [
            toSightingDto(row, {
              users: this.users,
              storage: this.storage,
              isOwner,
              points: p,
            }),
          ]
        : [];
    });
  }

  /**
   * The sighting a key already created. Signed-in reporters: keyed like the unique index
   * (reporterId, clientRequestId), whatever alert is in the URL. Anonymous ones have no
   * unique index (NULL reporter), so the lookup stays scoped to the alert.
   */
  private async findByRequestId(
    alertId: string,
    reporterId: string | null,
    clientRequestId: string,
  ): Promise<SightingDto | null> {
    const row = await this.prisma.sighting.findFirst({
      where: reporterId
        ? { reporterId, clientRequestId }
        : { alertId, reporterId: null, clientRequestId },
      include: this.include,
    });
    if (!row) return null;
    const [dto] = await this.toDtos([row], false);
    return dto ?? null;
  }

  /** The photo must be READY and uploaded by the reporter (anonymous uploads have no owner). */
  private async checkPhoto(
    reporterId: string | null,
    photoId: string,
  ): Promise<void> {
    const photo = reporterId
      ? await this.prisma.photo.findFirst({
          where: { id: photoId, ownerId: reporterId, status: 'READY' },
          select: { id: true },
        })
      : null;
    if (!photo) {
      throw new AppError(
        MEDIA_ERROR_CODES.PHOTO_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Photo not found',
        { photoIds: [photoId] },
      );
    }
  }
}
