import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ALERT_ERROR_CODES,
  ALERT_MAX_LAST_SEEN_AGE_DAYS,
  ANIMAL_ERROR_CODES,
  COMMON_ERROR_CODES,
  type CursorPage,
} from '@patudos/shared';
import { isUUID } from 'class-validator';
import { afterResponse } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { metresToKm1 } from '../common/geo.js';
import {
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { type Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { MATCHING_HOOK, type MatchingHook } from '../matching/matching-hook.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PosterService, toPosterLocale } from '../pdf/poster.service.js';
import { PostsService } from '../posts/posts.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UsersService } from '../users/users.service.js';
import { makeAlertSlug } from './alert-ids.js';
import {
  alertDetailVisibleWhere,
  alertVisibleWhere,
} from './alert-visibility.js';
import {
  alertInclude,
  type AlertRow,
  alertShareUrl,
  buildAlertSnapshot,
  toAlertDto,
} from './alert.mapper.js';
import { AlertsGeoRepository } from './alerts.geo.repository.js';
import {
  type AlertDto,
  type CreateAlertDto,
  type MarkAlertFoundDto,
  type MarkAlertFoundResponseDto,
  type MyAlertsQueryDto,
  type NearbyAlertsQueryDto,
  type UpdateAlertDto,
} from './dto/alert.dto.js';

/** A lastSeenAt this far ahead of the server clock is still accepted (phone clock skew). */
const FUTURE_TOLERANCE_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
/** Unique-constraint retries when a generated slug collides. */
const SLUG_ATTEMPTS = 2;

export function alertNotFound(): AppError {
  return new AppError(
    ALERT_ERROR_CODES.ALERT_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Alert not found',
  );
}

function alertNotActive(): AppError {
  return new AppError(
    ALERT_ERROR_CODES.ALERT_NOT_ACTIVE,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Alert is no longer active',
  );
}

/** 422 when `iso` is more than 5 min in the future or older than ALERT_MAX_LAST_SEEN_AGE_DAYS. */
function parseLastSeenAt(iso: string): Date {
  const date = new Date(iso);
  const now = Date.now();
  if (date.getTime() > now + FUTURE_TOLERANCE_MS) {
    throw new AppError(
      ALERT_ERROR_CODES.LAST_SEEN_IN_FUTURE,
      HttpStatus.UNPROCESSABLE_ENTITY,
      'lastSeenAt cannot be in the future',
    );
  }
  if (date.getTime() < now - ALERT_MAX_LAST_SEEN_AGE_DAYS * DAY_MS) {
    throw new AppError(
      COMMON_ERROR_CODES.VALIDATION_ERROR,
      HttpStatus.UNPROCESSABLE_ENTITY,
      `lastSeenAt cannot be older than ${ALERT_MAX_LAST_SEEN_AGE_DAYS} days`,
      [{ field: 'lastSeenAt', constraints: ['tooOld'] }],
    );
  }
  return date;
}

function alreadyActive(alertId?: string): AppError {
  return new AppError(
    ALERT_ERROR_CODES.ALERT_ALREADY_ACTIVE,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'This animal already has an active alert',
    alertId ? { alertId } : undefined,
  );
}

/** Which unique index of LostAlert a P2002 hit (null: not a unique violation / another one). */
function alertUniqueTarget(
  err: unknown,
): 'slug' | 'activePerAnimal' | 'clientRequestId' | null {
  const constraint = uniqueViolation(err);
  if (!constraint) return null;
  // Partial index added in migration 20260926190000_phase3_active_alert_unique.
  if (constraint.includes('LostAlert_one_active_per_animal'))
    return 'activePerAnimal';
  if (constraint.includes('publicSlug')) return 'slug';
  if (constraint.includes('clientRequestId')) return 'clientRequestId';
  return null;
}

@Injectable()
export class AlertsService {
  readonly include: ReturnType<typeof alertInclude>;
  private readonly webBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly blocks: BlocksService,
    private readonly posts: PostsService,
    private readonly notifications: NotificationsService,
    private readonly geo: AlertsGeoRepository,
    private readonly posters: PosterService,
    @Inject(MATCHING_HOOK) private readonly matching: MatchingHook,
    config: ConfigService<Env, true>,
  ) {
    this.include = alertInclude(users);
    this.webBaseUrl = config.get('WEB_BASE_URL', { infer: true });
  }

  shareUrl(slug: string): string {
    return alertShareUrl(this.webBaseUrl, slug);
  }

  // ---------- mapping ----------

  /** Maps rows to DTOs, reading every last-seen point in one query. */
  async toDtos(
    rows: AlertRow[],
    viewerId: string | null,
    distances?: Map<string, number>,
  ): Promise<AlertDto[]> {
    const points = await this.geo.readLastSeen(rows.map((r) => r.id));
    return rows.flatMap((row) => {
      const lastSeen = points.get(row.id);
      if (!lastSeen) return [];
      return [
        toAlertDto(row, {
          users: this.users,
          storage: this.storage,
          viewerId,
          lastSeen,
          webBaseUrl: this.webBaseUrl,
          distanceKm: distances?.get(row.id),
        }),
      ];
    });
  }

  async toDto(
    row: AlertRow,
    viewerId: string | null,
    distanceKm?: number,
  ): Promise<AlertDto> {
    const distances =
      distanceKm === undefined ? undefined : new Map([[row.id, distanceKm]]);
    const [dto] = await this.toDtos([row], viewerId, distances);
    if (!dto) throw alertNotFound();
    return dto;
  }

  // ---------- reads ----------

  /** Prisma `where` for alerts `viewerId` may see (see alert-visibility.ts). */
  async visibleFor(
    viewerId: string | null,
  ): Promise<Prisma.LostAlertWhereInput> {
    return alertVisibleWhere(
      viewerId,
      await this.blocks.hiddenUserIds(viewerId),
    );
  }

  private async detailVisibleFor(
    viewerId: string | null,
  ): Promise<Prisma.LostAlertWhereInput> {
    return alertDetailVisibleWhere(
      viewerId,
      await this.blocks.hiddenUserIds(viewerId),
    );
  }

  /** The alert row if the viewer may see it (ACTIVE for others); otherwise 404 ALERT_NOT_FOUND. */
  async findVisibleOrThrow(
    id: string,
    viewerId: string | null,
  ): Promise<AlertRow> {
    if (!isUUID(id)) throw alertNotFound();
    const row = await this.prisma.lostAlert.findFirst({
      where: { id, ...(await this.visibleFor(viewerId)) },
      include: this.include,
    });
    if (!row) throw alertNotFound();
    return row;
  }

  /** The detail: also FOUND alerts for others, read-only and redacted (alertDetailVisibleWhere). */
  async get(id: string, viewerId: string | null): Promise<AlertDto> {
    const row = isUUID(id)
      ? await this.prisma.lostAlert.findFirst({
          where: { id, ...(await this.detailVisibleFor(viewerId)) },
          include: this.include,
        })
      : null;
    if (!row) throw alertNotFound();
    return this.toDto(row, viewerId);
  }

  /** Same visibility rule as `get`, by public slug (web page `/a/:slug`). */
  async getBySlug(slug: string, viewerId: string | null): Promise<AlertDto> {
    const row = await this.prisma.lostAlert.findFirst({
      where: { publicSlug: slug, ...(await this.detailVisibleFor(viewerId)) },
      include: this.include,
    });
    if (!row) throw alertNotFound();
    return this.toDto(row, viewerId);
  }

  /**
   * The public web page `/a/:slug` (always anonymous): ACTIVE alerts and FOUND ones (the
   * happy ending stays shareable, without the exact point or the reward). CANCELLED and unknown
   * slugs → 404 ALERT_NOT_FOUND.
   */
  async findPublicBySlug(slug: string): Promise<AlertRow> {
    const row = await this.prisma.lostAlert.findFirst({
      where: { publicSlug: slug, status: { in: ['ACTIVE', 'FOUND'] } },
      include: this.include,
    });
    if (!row) throw alertNotFound();
    return row;
  }

  /**
   * For actions of non-owners (sightings): the alert exists and its owner is not blocked
   * either way (else 404), and it is ACTIVE (else 422 ALERT_NOT_ACTIVE).
   */
  async assertActiveVisible(
    id: string,
    viewerId: string | null,
  ): Promise<AlertRow> {
    if (!isUUID(id)) throw alertNotFound();
    const hidden = await this.blocks.hiddenUserIds(viewerId);
    const row = await this.prisma.lostAlert.findFirst({
      where: { id, ownerId: { notIn: hidden } },
      include: this.include,
    });
    if (!row) throw alertNotFound();
    if (row.status !== 'ACTIVE') throw alertNotActive();
    return row;
  }

  async listMine(
    ownerId: string,
    query: MyAlertsQueryDto,
  ): Promise<CursorPage<AlertDto>> {
    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.lostAlert.findMany({
      where: {
        ownerId,
        ...(query.status ? { status: query.status } : {}),
        ...cursorWhere(key),
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.include,
    });
    return this.page(rows, query.limit, ownerId);
  }

  /** ACTIVE alerts around a point (ids + distance via SQL, rows hydrated with Prisma). */
  async listNearby(
    query: NearbyAlertsQueryDto,
    viewerId: string | null,
  ): Promise<CursorPage<AlertDto>> {
    const hits = await this.geo.nearby({
      point: { lat: query.lat, lng: query.lng },
      radiusKm: query.radiusKm,
      hiddenUserIds: await this.blocks.hiddenUserIds(viewerId),
      cursor: decodeCursor(query.cursor),
      take: query.limit + 1,
    });
    if (hits.length === 0) return { items: [], nextCursor: null };

    const rows = await this.prisma.lostAlert.findMany({
      where: { id: { in: hits.map((h) => h.id) } },
      include: this.include,
    });
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const ordered = hits.flatMap((h) => {
      const row = rowById.get(h.id);
      return row ? [{ ...h, row }] : [];
    });
    const distances = new Map(
      ordered.map((h) => [h.id, metresToKm1(h.distanceM)]),
    );
    return this.page(
      ordered.map((h) => h.row),
      query.limit,
      viewerId,
      distances,
    );
  }

  // ---------- writes ----------

  /**
   * Creates an ACTIVE alert for one of the caller's animals. With an Idempotency-Key, a
   * replay returns the alert created by the first request (`created: false`).
   */
  async create(
    ownerId: string,
    dto: CreateAlertDto,
    idemKey: string | null,
  ): Promise<{ alert: AlertDto; created: boolean }> {
    if (idemKey) {
      const existing = await this.findByRequestId(ownerId, idemKey);
      if (existing) return { alert: existing, created: false };
    }

    const lastSeenAt = parseLastSeenAt(dto.lastSeenAt);
    const animal = await this.prisma.animal.findFirst({
      where: { id: dto.animalId, ownerId },
      include: { photos: { orderBy: { position: 'asc' } } },
    });
    if (!animal) {
      throw new AppError(
        ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Animal not found',
      );
    }

    let id: string;
    try {
      id = await this.insertWithSlugRetry(animal.name, async (publicSlug) =>
        this.prisma.$transaction(async (tx) => {
          const active = await tx.lostAlert.findFirst({
            where: { animalId: animal.id, status: 'ACTIVE' },
            select: { id: true },
          });
          // Friendly pre-check; the partial unique index settles concurrent requests.
          if (active) throw alreadyActive(active.id);
          const row = await tx.lostAlert.create({
            data: {
              animalId: animal.id,
              ownerId,
              publicSlug,
              lastSeenAt,
              description: dto.description || null,
              rewardCents: dto.rewardCents ?? null,
              snapshot: buildAlertSnapshot(
                animal,
              ) as unknown as Prisma.InputJsonObject,
              clientRequestId: idemKey,
              photos: {
                create: animal.photos.map((p, position) => ({
                  photoId: p.photoId,
                  position,
                })),
              },
            },
            select: { id: true },
          });
          await this.geo.setLastSeen(tx, row.id, dto.lastSeenLocation);
          return row.id;
        }),
      );
    } catch (err) {
      // Two concurrent requests with the same key: the loser returns the winner's alert.
      if (idemKey && alertUniqueTarget(err) === 'clientRequestId') {
        const existing = await this.findByRequestId(ownerId, idemKey);
        if (existing) return { alert: existing, created: false };
      }
      throw err;
    }

    const alert = await this.get(id, ownerId);
    afterResponse('alert-created', () =>
      Promise.all([
        this.notifications
          .notifyNearby({
            type: 'ALERT_NEARBY',
            point: dto.lastSeenLocation,
            excludeUserId: ownerId,
            payload: (distanceKm) => ({
              alertId: id,
              animalName: animal.name,
              species: animal.species,
              distanceKm,
            }),
          })
          // Shown to the owner: "Avisámos N pessoas perto" (or share it now when 0).
          .then(({ notified }) =>
            this.prisma.lostAlert.update({
              where: { id },
              data: { notifiedCount: notified },
              select: { id: true },
            }),
          ),
        this.matching.runForAlert(id),
      ]),
    );
    return { alert, created: true };
  }

  async update(
    ownerId: string,
    id: string,
    dto: UpdateAlertDto,
  ): Promise<AlertDto> {
    const current = await this.findOwnOrThrow(id, ownerId);
    if (current.status !== 'ACTIVE') throw alertNotActive();
    const lastSeenAt =
      dto.lastSeenAt === undefined
        ? undefined
        : parseLastSeenAt(dto.lastSeenAt);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.lostAlert.updateMany({
        where: { id, status: 'ACTIVE' },
        data: {
          lastSeenAt,
          description:
            dto.description === undefined ? undefined : dto.description || null,
          rewardCents: dto.rewardCents,
        },
      });
      if (count === 0) throw alertNotActive();
      if (dto.lastSeenLocation)
        await this.geo.setLastSeen(tx, id, dto.lastSeenLocation);
    });
    // Where/when the animal was last seen drives the matching: look again (after the
    // response, like on creation). Existing matches keep their dismissals.
    if (dto.lastSeenLocation || lastSeenAt) {
      afterResponse('alert-updated', () => this.matching.runForAlert(id));
    }
    return this.get(id, ownerId);
  }

  /** ACTIVE → FOUND; optionally publishes a REUNION post with the alert photos. */
  async markFound(
    ownerId: string,
    id: string,
    dto: MarkAlertFoundDto,
  ): Promise<MarkAlertFoundResponseDto> {
    const current = await this.findOwnOrThrow(id, ownerId);
    const reunionPostId = await this.prisma.$transaction(async (tx) => {
      await this.resolve(tx, id, 'FOUND');
      if (!dto.createPost) return null;
      return this.posts.createReunionPost(
        ownerId,
        {
          alertId: id,
          animalId: current.animalId,
          photoIds: current.photos.map((p) => p.photoId),
          caption: dto.caption ?? '',
        },
        tx,
      );
    });
    return { alert: await this.get(id, ownerId), reunionPostId };
  }

  /** ACTIVE → CANCELLED. */
  async cancel(ownerId: string, id: string): Promise<AlertDto> {
    await this.findOwnOrThrow(id, ownerId);
    await this.resolve(this.prisma, id, 'CANCELLED');
    return this.get(id, ownerId);
  }

  /** The printable A4 poster of one of the caller's alerts, in the caller's language. */
  async poster(
    ownerId: string,
    id: string,
  ): Promise<{ pdf: Buffer; slug: string }> {
    return this.renderPoster(await this.findOwnOrThrow(id, ownerId));
  }

  /** The same poster for anyone, from the public page; ACTIVE alerts only (else 404). */
  async publicPoster(slug: string): Promise<{ pdf: Buffer; slug: string }> {
    const row = await this.prisma.lostAlert.findFirst({
      where: { publicSlug: slug, status: 'ACTIVE' },
      include: this.include,
    });
    if (!row) throw alertNotFound();
    return this.renderPoster(row);
  }

  /** Rendered in the owner's language, whoever downloads it. */
  private async renderPoster(
    row: AlertRow,
  ): Promise<{ pdf: Buffer; slug: string }> {
    const owner = await this.prisma.user.findUniqueOrThrow({
      where: { id: row.ownerId },
      select: { locale: true },
    });
    const pdf = await this.posters.forAlert(
      row,
      this.shareUrl(row.publicSlug),
      toPosterLocale(owner.locale),
    );
    return { pdf, slug: row.publicSlug };
  }

  /** The caller's alert (any status); others and unknown ids get 404 ALERT_NOT_FOUND. */
  async findOwnOrThrow(id: string, ownerId: string): Promise<AlertRow> {
    const row = isUUID(id)
      ? await this.prisma.lostAlert.findFirst({
          where: { id, ownerId },
          include: this.include,
        })
      : null;
    if (!row) throw alertNotFound();
    return row;
  }

  // ---------- helpers ----------

  private async page(
    rows: AlertRow[],
    limit: number,
    viewerId: string | null,
    distances?: Map<string, number>,
  ): Promise<CursorPage<AlertDto>> {
    const dtos = await this.toDtos(rows.slice(0, limit), viewerId, distances);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    const page = toPage(rows, limit, (row) => byId.get(row.id));
    return {
      items: page.items.filter((d): d is AlertDto => d !== undefined),
      nextCursor: page.nextCursor,
    };
  }

  private async findByRequestId(
    ownerId: string,
    clientRequestId: string,
  ): Promise<AlertDto | null> {
    const row = await this.prisma.lostAlert.findFirst({
      where: { ownerId, clientRequestId },
      include: this.include,
    });
    return row ? this.toDto(row, ownerId) : null;
  }

  /** Guarded ACTIVE → status transition; 422 when the alert is already resolved. */
  private async resolve(
    db: Prisma.TransactionClient,
    id: string,
    status: 'FOUND' | 'CANCELLED',
  ): Promise<void> {
    const { count } = await db.lostAlert.updateMany({
      where: { id, status: 'ACTIVE' },
      data: { status, resolvedAt: new Date() },
    });
    if (count === 0) throw alertNotActive();
  }

  /**
   * Runs `insert` with a fresh slug, retrying once when the slug collides. A concurrent
   * ACTIVE alert for the same animal (partial unique index) becomes 422 ALERT_ALREADY_ACTIVE;
   * any other error (e.g. a clientRequestId collision) is rethrown for the caller.
   */
  private async insertWithSlugRetry(
    animalName: string,
    insert: (slug: string) => Promise<string>,
  ): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await insert(makeAlertSlug(animalName));
      } catch (err) {
        const target = alertUniqueTarget(err);
        if (target === 'slug' && attempt < SLUG_ATTEMPTS) continue;
        if (target === 'activePerAnimal') throw alreadyActive();
        throw err;
      }
    }
  }
}
