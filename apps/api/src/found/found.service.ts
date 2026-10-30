import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CursorPage,
  FOUND_ERROR_CODES,
  MEDIA_ERROR_CODES,
  type PublicOrgFoundReport,
} from '@patudos/shared';
import { isUUID } from 'class-validator';
import { afterResponse } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { fuzzLatLng, metresToKm1 } from '../common/geo.js';
import {
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { FUTURE_TOLERANCE_MS } from '../common/clock.js';
import { type Match, type Prisma } from '../generated/prisma/client.js';
import { type PhotoDto, toPhotoDto } from '../media/photo.mapper.js';
import { MatchingService } from '../matching/matching.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UsersService } from '../users/users.service.js';
import {
  type CreateFoundReportDto,
  type FoundReportDto,
  type MyFoundReportsQueryDto,
  type NearbyFoundQueryDto,
  type UpdateFoundReportDto,
} from './dto/found.dto.js';
import {
  exactLocationReportIds,
  foundVisibleWhere,
  seesExactLocation,
} from './found-visibility.js';
import { FoundGeoRepository } from './found.geo.repository.js';
import {
  foundInclude,
  type FoundRow,
  orgReportsWhere,
  toFoundDto,
} from './found.mapper.js';

export function foundReportNotFound(): AppError {
  return new AppError(
    FOUND_ERROR_CODES.FOUND_REPORT_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Found report not found',
  );
}

function notOpen(): AppError {
  return new AppError(
    FOUND_ERROR_CODES.FOUND_REPORT_NOT_OPEN,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Found report is no longer open',
  );
}

function parseFoundAt(iso: string): Date {
  const date = new Date(iso);
  if (date.getTime() > Date.now() + FUTURE_TOLERANCE_MS) {
    throw new AppError(
      FOUND_ERROR_CODES.FOUND_AT_IN_FUTURE,
      HttpStatus.UNPROCESSABLE_ENTITY,
      'foundAt cannot be in the future',
    );
  }
  return date;
}

export interface CreatedFoundReport {
  report: FoundReportDto;
  /** Rows of the report's matches, best score first (DTOs are built by the caller). */
  matches: Match[];
  created: boolean;
}

@Injectable()
export class FoundService {
  readonly include: ReturnType<typeof foundInclude>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly blocks: BlocksService,
    private readonly notifications: NotificationsService,
    private readonly matching: MatchingService,
    private readonly geo: FoundGeoRepository,
  ) {
    this.include = foundInclude(users);
  }

  // ---------- mapping ----------

  /**
   * Maps rows to DTOs with one query for the points and, for a signed-in viewer, one for
   * the matches + replies that entitle them to exact points (found-visibility.ts).
   */
  async toDtos(
    rows: FoundRow[],
    viewerId: string | null,
    distances?: Map<string, number>,
  ): Promise<FoundReportDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const points = await this.geo.readLocations(ids);
    const needMatchCheck = rows
      .filter((r) => viewerId !== null && r.reporterId !== viewerId)
      .map((r) => r.id);
    const matched = viewerId
      ? await exactLocationReportIds(this.prisma, viewerId, needMatchCheck)
      : new Set<string>();
    return rows.flatMap((row) => {
      const p = points.get(row.id);
      if (!p) return [];
      return [
        toFoundDto(row, {
          users: this.users,
          storage: this.storage,
          viewerId,
          points: p,
          exact: seesExactLocation(viewerId, row, matched),
          distanceKm: distances?.get(row.id),
        }),
      ];
    });
  }

  // ---------- reads ----------

  async visibleFor(
    viewerId: string | null,
  ): Promise<Prisma.FoundReportWhereInput> {
    return foundVisibleWhere(
      viewerId,
      await this.blocks.hiddenUserIds(viewerId),
    );
  }

  /** OPEN reports for everyone (except blocked either way); other statuses: reporter only. */
  async get(id: string, viewerId: string | null): Promise<FoundReportDto> {
    if (!isUUID(id)) throw foundReportNotFound();
    const row = await this.prisma.foundReport.findFirst({
      where: { id, ...(await this.visibleFor(viewerId)) },
      include: this.include,
    });
    if (!row) throw foundReportNotFound();
    const [dto] = await this.toDtos([row], viewerId);
    if (!dto) throw foundReportNotFound();
    return dto;
  }

  /** The caller's report (any status); others and unknown ids get 404. */
  async findOwnOrThrow(id: string, reporterId: string): Promise<FoundRow> {
    const row = isUUID(id)
      ? await this.prisma.foundReport.findFirst({
          where: { id, reporterId },
          include: this.include,
        })
      : null;
    if (!row) throw foundReportNotFound();
    return row;
  }

  async listMine(
    reporterId: string,
    query: MyFoundReportsQueryDto,
  ): Promise<CursorPage<FoundReportDto>> {
    const rows = await this.prisma.foundReport.findMany({
      where: {
        reporterId,
        ...(query.status ? { status: query.status } : {}),
        ...cursorWhere(decodeCursor(query.cursor)),
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.include,
    });
    return this.page(rows, query.limit, reporterId);
  }

  /**
   * An organization's "Animais recolhidos" (`orgReportsWhere`), newest first, with the usual
   * visibility and location rules for `viewerId`.
   */
  async listHeldByOrganization(
    org: { userId: string; createdAt: Date },
    viewerId: string | null,
    query: { cursor?: string; limit: number },
  ): Promise<CursorPage<FoundReportDto>> {
    const rows = await this.prisma.foundReport.findMany({
      where: {
        AND: [
          orgReportsWhere(org.userId, org.createdAt),
          await this.visibleFor(viewerId),
          cursorWhere(decodeCursor(query.cursor)),
        ],
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.include,
    });
    return this.page(rows, query.limit, viewerId);
  }

  /**
   * The newest `take` "Animais recolhidos" for an organization's public web page: no location
   * at all (the animal is at the organization's address), no reporter.
   */
  async publicOrgPageReports(
    org: { userId: string; createdAt: Date },
    take: number,
  ): Promise<PublicOrgFoundReport[]> {
    const rows = await this.prisma.foundReport.findMany({
      where: orgReportsWhere(org.userId, org.createdAt),
      orderBy: [...cursorOrderBy],
      take,
      include: {
        photos: { include: { photo: true }, orderBy: { position: 'asc' } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      species: r.species,
      size: r.size,
      colors: r.colors,
      sex: r.sex,
      custody: r.custody,
      note: r.note,
      foundAt: r.foundAt.toISOString(),
      photos: r.photos
        .map((fp) => toPhotoDto(fp.photo, this.storage))
        .filter((p): p is PhotoDto => p !== null),
    }));
  }

  /** OPEN reports around a point (on the public point; ids via SQL, rows via Prisma). */
  async listNearby(
    query: NearbyFoundQueryDto,
    viewerId: string | null,
  ): Promise<CursorPage<FoundReportDto>> {
    const hits = await this.geo.nearby({
      point: { lat: query.lat, lng: query.lng },
      radiusKm: query.radiusKm,
      hiddenUserIds: await this.blocks.hiddenUserIds(viewerId),
      cursor: decodeCursor(query.cursor),
      take: query.limit + 1,
    });
    if (hits.length === 0) return { items: [], nextCursor: null };

    const rows = await this.prisma.foundReport.findMany({
      where: { id: { in: hits.map((h) => h.id) } },
      include: this.include,
    });
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const ordered = hits.flatMap((h) => {
      const row = rowById.get(h.id);
      return row ? [row] : [];
    });
    const distances = new Map(
      hits.map((h) => [h.id, metresToKm1(h.distanceM)]),
    );
    return this.page(ordered, query.limit, viewerId, distances);
  }

  // ---------- writes ----------

  /**
   * Creates an OPEN report (exact + fuzzed public point) and matches it against ACTIVE
   * alerts before answering. With an Idempotency-Key a replay returns the first report and
   * its current matches (`created: false`).
   */
  async create(
    reporterId: string,
    dto: CreateFoundReportDto,
    idemKey: string | null,
  ): Promise<CreatedFoundReport> {
    if (idemKey) {
      const existing = await this.findByRequestId(reporterId, idemKey);
      if (existing) return existing;
    }

    const foundAt = parseFoundAt(dto.foundAt);
    const photoIds = await this.checkPhotos(reporterId, dto.photoIds);
    const publicPoint = fuzzLatLng(dto.location);

    let id: string;
    try {
      id = await this.prisma.$transaction(async (tx) => {
        const row = await tx.foundReport.create({
          data: {
            reporterId,
            species: dto.species,
            size: dto.size,
            colors: [...new Set(dto.colors)],
            sex: dto.sex,
            custody: dto.custody,
            note: dto.note || null,
            foundAt,
            clientRequestId: idemKey,
            photos: {
              create: photoIds.map((photoId, position) => ({
                photoId,
                position,
              })),
            },
          },
          select: { id: true },
        });
        await this.geo.setLocations(tx, row.id, dto.location, publicPoint);
        return row.id;
      });
    } catch (err) {
      // Two concurrent requests with the same key: the loser returns the winner's report.
      if (idemKey && uniqueViolation(err)?.includes('clientRequestId')) {
        const existing = await this.findByRequestId(reporterId, idemKey);
        if (existing) return existing;
      }
      throw err;
    }

    // Synchronous matching (PLAN §4): the reporter sees the candidates right away.
    const matches = await this.matching.runForFound(id);
    const report = await this.get(id, reporterId);
    afterResponse('found-created', () =>
      this.notifications.notifyNearby({
        type: 'FOUND_NEARBY',
        // The public point: the distance in the push must not pinpoint the exact spot.
        point: publicPoint,
        excludeUserId: reporterId,
        payload: (distanceKm) => ({
          foundReportId: id,
          species: dto.species,
          distanceKm,
        }),
      }),
    );
    return { report, matches, created: true };
  }

  /** Reporter only; OPEN only. `status` resolves the report (REUNITED / CLOSED). */
  async update(
    reporterId: string,
    id: string,
    dto: UpdateFoundReportDto,
  ): Promise<FoundReportDto> {
    const current = await this.findOwnOrThrow(id, reporterId);
    if (current.status !== 'OPEN') throw notOpen();
    const { count } = await this.prisma.foundReport.updateMany({
      where: { id, status: 'OPEN' },
      data: {
        note: dto.note === undefined ? undefined : dto.note || null,
        ...(dto.status ? { status: dto.status, resolvedAt: new Date() } : {}),
      },
    });
    if (count === 0) throw notOpen();
    return this.get(id, reporterId);
  }

  // ---------- helpers ----------

  private async page(
    rows: FoundRow[],
    limit: number,
    viewerId: string | null,
    distances?: Map<string, number>,
  ): Promise<CursorPage<FoundReportDto>> {
    const dtos = await this.toDtos(rows.slice(0, limit), viewerId, distances);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    const page = toPage(rows, limit, (row) => byId.get(row.id));
    return {
      items: page.items.filter((d): d is FoundReportDto => d !== undefined),
      nextCursor: page.nextCursor,
    };
  }

  private async findByRequestId(
    reporterId: string,
    clientRequestId: string,
  ): Promise<CreatedFoundReport | null> {
    const row = await this.prisma.foundReport.findFirst({
      where: { reporterId, clientRequestId },
      include: this.include,
    });
    if (!row) return null;
    const [report] = await this.toDtos([row], reporterId);
    if (!report) return null;
    const matches = await this.prisma.match.findMany({
      where: { foundReportId: row.id, dismissedAt: null },
      orderBy: [{ score: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    return { report, matches, created: false };
  }

  /** READY photos uploaded by the reporter, de-duplicated in order; else 404. */
  private async checkPhotos(
    ownerId: string,
    photoIds: string[],
  ): Promise<string[]> {
    const unique = [...new Set(photoIds)];
    if (unique.length === 0) return [];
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
        { photoIds: unique.filter((pid) => !ok.has(pid)) },
      );
    }
    return unique;
  }
}
