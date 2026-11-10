import { HttpStatus, Injectable } from '@nestjs/common';
import {
  COMMON_ERROR_CODES,
  type CursorPage,
  MODERATION_ERROR_CODES,
} from '@patudos/shared';
import { TokenService } from '../auth/token.service.js';
import { AppError } from '../common/errors/app-error.js';
import {
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PhotoCleanupService } from '../media/photo-cleanup.service.js';
import { publicOrgWhere } from '../organizations/org-visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import {
  type AdminReportsQueryDto,
  type CreateReportDto,
  type CreatedReportDto,
  type ReportDto,
  type ReportTargetDto,
  type ReportTargetType,
  type ResolveReportDto,
} from './dto/report.dto.js';
import { INVALID_ACTION, buildResolution, excerpt } from './report.helpers.js';

/** Either the root client or the transaction client — the target lookups work with both. */
type Db = Prisma.TransactionClient;

type ReportRow = Prisma.ReportGetPayload<{
  include: { reporter: { select: UsersService['publicSelect'] } };
}>;

/** Snapshots keyed by `${targetType}:${targetId}`; missing key = target deleted. */
type TargetMap = Map<string, ReportTargetDto>;

const targetKey = (type: ReportTargetType, id: string) => `${type}:${id}`;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly tokens: TokenService,
    private readonly photoCleanup: PhotoCleanupService,
  ) {}

  // ---------- reporting ----------

  async create(
    reporterId: string,
    dto: CreateReportDto,
  ): Promise<CreatedReportDto> {
    const targetId =
      dto.targetType === 'USER'
        ? await this.userTargetId(dto.targetId)
        : dto.targetId;
    const responsible = await this.responsibleUserId(
      this.prisma,
      dto.targetType,
      targetId,
    );
    if (!responsible) {
      throw new AppError(
        COMMON_ERROR_CODES.NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Target not found',
      );
    }
    if (responsible === reporterId) {
      throw new AppError(
        MODERATION_ERROR_CODES.CANNOT_REPORT_SELF,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'You cannot report your own content or account',
      );
    }
    try {
      return await this.prisma.report.create({
        data: {
          reporterId,
          targetType: dto.targetType,
          targetId,
          reason: dto.reason,
          details: dto.details ? dto.details : null,
        },
        select: { id: true, status: true },
      });
    } catch (err) {
      if (uniqueViolation(err) !== null) {
        throw new AppError(
          MODERATION_ERROR_CODES.ALREADY_REPORTED,
          HttpStatus.CONFLICT,
          'You already reported this',
        );
      }
      throw err;
    }
  }

  /**
   * A USER report from an organization's profile names the organization id: its account id is
   * never in the public organization DTOs. Only a public organization resolves (it is the only
   * one with a profile); the report is stored against the account, like any USER report.
   */
  private async userTargetId(id: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (user) return id;
    const org = await this.prisma.organization.findFirst({
      where: { id, ...publicOrgWhere },
      select: { userId: true },
    });
    return org?.userId ?? id;
  }

  // ---------- admin queue ----------

  async list(query: AdminReportsQueryDto): Promise<CursorPage<ReportDto>> {
    const key = decodeCursor(query.cursor);
    const rows = await this.prisma.report.findMany({
      where: { status: query.status, ...cursorWhere(key) },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: { reporter: { select: this.users.publicSelect } },
    });
    const targets = await this.loadTargets(rows.slice(0, query.limit));
    return toPage(rows, query.limit, (row) => this.toDto(row, targets));
  }

  async get(id: string): Promise<ReportDto> {
    const row = await this.prisma.report.findUnique({
      where: { id },
      include: { reporter: { select: this.users.publicSelect } },
    });
    if (!row) throw reportNotFound();
    const targets = await this.loadTargets([row]);
    return this.toDto(row, targets);
  }

  /**
   * One moderator decision closes every OPEN report on the same target: the
   * content is hidden (or the user suspended) once, and the pile gets the same
   * status, resolution and reviewer.
   */
  async resolve(
    adminId: string,
    id: string,
    dto: ResolveReportDto,
  ): Promise<ReportDto> {
    const report = await this.prisma.report.findUnique({
      where: { id },
      select: { id: true, status: true, targetType: true, targetId: true },
    });
    if (!report) throw reportNotFound();
    if (report.status !== 'OPEN') {
      throw new AppError(
        MODERATION_ERROR_CODES.REPORT_ALREADY_RESOLVED,
        HttpStatus.CONFLICT,
        'Report already resolved',
      );
    }
    if (
      dto.action === 'HIDE_CONTENT' &&
      (report.targetType === 'USER' || report.targetType === 'ANIMAL')
    ) {
      throw invalidAction(
        `HIDE_CONTENT does not apply to ${report.targetType}`,
      );
    }

    const status = dto.action === 'DISMISS' ? 'DISMISSED' : 'ACTIONED';
    const resolution = buildResolution(dto.action, dto.note);
    const now = new Date();

    const { suspendedUserId, photoIds } = await this.prisma.$transaction(
      async (tx) => {
        let suspended: string | null = null;
        let photoIds: string[] = [];
        if (dto.action === 'HIDE_CONTENT') {
          photoIds = await this.hideContent(
            tx,
            report.targetType,
            report.targetId,
            now,
          );
        } else if (dto.action === 'SUSPEND_USER') {
          suspended = await this.suspendResponsible(
            tx,
            report.targetType,
            report.targetId,
          );
          await this.takeDownLostAndFound(tx, suspended, now);
        }
        await tx.report.updateMany({
          where: {
            OR: [
              { id: report.id },
              {
                targetType: report.targetType,
                targetId: report.targetId,
                status: 'OPEN',
              },
            ],
          },
          data: { status, resolution, reviewedById: adminId, reviewedAt: now },
        });
        return { suspendedUserId: suspended, photoIds };
      },
    );

    // After the commit: the guard already rejects the suspended user, this just
    // makes sure no refresh token of theirs keeps working.
    if (suspendedUserId) await this.tokens.revokeAllForUser(suspendedUserId);
    // A removed sighting's photo is no longer referenced by anything.
    await this.photoCleanup.deleteIfUnreferenced(photoIds);

    return this.get(id);
  }

  // ---------- actions ----------

  private async hideContent(
    tx: Db,
    type: ReportTargetType,
    targetId: string,
    now: Date,
  ): Promise<string[]> {
    if (type === 'POST') {
      const post = await tx.post.findUnique({
        where: { id: targetId },
        select: { animals: { select: { animalId: true } } },
      });
      if (!post) throw targetGone();
      // Guarded update so two moderators cannot both decrement the counters.
      const { count } = await tx.post.updateMany({
        where: { id: targetId, hiddenAt: null },
        data: { hiddenAt: now },
      });
      if (count === 1 && post.animals.length) {
        await tx.animal.updateMany({
          where: {
            id: { in: post.animals.map((a) => a.animalId) },
            postsCount: { gt: 0 },
          },
          data: { postsCount: { decrement: 1 } },
        });
      }
      return [];
    }
    if (type === 'COMMENT') {
      const comment = await tx.comment.findUnique({
        where: { id: targetId },
        select: { postId: true },
      });
      if (!comment) throw targetGone();
      const { count } = await tx.comment.updateMany({
        where: { id: targetId, hiddenAt: null },
        data: { hiddenAt: now },
      });
      if (count === 1) {
        await tx.post.updateMany({
          where: { id: comment.postId, commentsCount: { gt: 0 } },
          data: { commentsCount: { decrement: 1 } },
        });
      }
      return [];
    }
    if (type === 'ALERT') {
      // Same end state as the owner cancelling it: off the map, lists and public page.
      const alert = await tx.lostAlert.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      if (!alert) throw targetGone();
      await tx.lostAlert.updateMany({
        where: { id: targetId, status: 'ACTIVE' },
        data: { status: 'CANCELLED', resolvedAt: now },
      });
      return [];
    }
    if (type === 'FOUND_REPORT') {
      const found = await tx.foundReport.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      if (!found) throw targetGone();
      await tx.foundReport.updateMany({
        where: { id: targetId, status: 'OPEN' },
        data: { status: 'CLOSED', resolvedAt: now },
      });
      return [];
    }
    if (type === 'SIGHTING') {
      // Sightings have no status: the row goes (it is also the owner's trail point).
      const sighting = await tx.sighting.findUnique({
        where: { id: targetId },
        select: { photoId: true },
      });
      const { count } = await tx.sighting.deleteMany({
        where: { id: targetId },
      });
      if (count === 0) throw targetGone();
      return sighting?.photoId ? [sighting.photoId] : [];
    }
    throw invalidAction(`HIDE_CONTENT does not apply to ${type}`);
  }

  /**
   * A suspended user's live alerts and found reports stop showing up for everyone, and they
   * stop receiving anything: their alert zone is switched off and their devices are dropped
   * (a scammer kept getting "dog lost 800 m away" pushes — decision 54).
   */
  private async takeDownLostAndFound(
    tx: Db,
    userId: string,
    now: Date,
  ): Promise<void> {
    await tx.alertZone.updateMany({
      where: { userId },
      data: { enabled: false },
    });
    await tx.device.deleteMany({ where: { userId } });
    await tx.lostAlert.updateMany({
      where: { ownerId: userId, status: 'ACTIVE' },
      data: { status: 'CANCELLED', resolvedAt: now },
    });
    await tx.foundReport.updateMany({
      where: { reporterId: userId, status: 'OPEN' },
      data: { status: 'CLOSED', resolvedAt: now },
    });
  }

  /** Suspends the user behind the target and returns their id. */
  private async suspendResponsible(
    tx: Db,
    type: ReportTargetType,
    targetId: string,
  ): Promise<string> {
    const userId = await this.responsibleUserId(tx, type, targetId);
    if (!userId) throw targetGone();
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (!user) throw targetGone();
    if (user.role === 'ADMIN') {
      throw invalidAction('Administrators cannot be suspended from the queue');
    }
    await tx.user.update({
      where: { id: userId },
      data: { status: 'SUSPENDED' },
    });
    return userId;
  }

  /** The user accountable for a target (author/owner/the user), or null when it no longer exists. */
  private async responsibleUserId(
    db: Db,
    type: ReportTargetType,
    targetId: string,
  ): Promise<string | null> {
    switch (type) {
      case 'POST': {
        const row = await db.post.findUnique({
          where: { id: targetId },
          select: { authorId: true },
        });
        return row?.authorId ?? null;
      }
      case 'COMMENT': {
        const row = await db.comment.findUnique({
          where: { id: targetId },
          select: { authorId: true },
        });
        return row?.authorId ?? null;
      }
      case 'USER': {
        const row = await db.user.findUnique({
          where: { id: targetId },
          select: { id: true },
        });
        return row?.id ?? null;
      }
      case 'ANIMAL': {
        const row = await db.animal.findUnique({
          where: { id: targetId },
          select: { ownerId: true },
        });
        return row?.ownerId ?? null;
      }
      case 'ALERT': {
        const row = await db.lostAlert.findUnique({
          where: { id: targetId },
          select: { ownerId: true },
        });
        return row?.ownerId ?? null;
      }
      case 'SIGHTING': {
        const row = await db.sighting.findUnique({
          where: { id: targetId },
          select: { reporterId: true },
        });
        if (!row) return null;
        // Anonymous (web) sightings have nobody to hold accountable.
        if (!row.reporterId) throw anonymousSighting();
        return row.reporterId;
      }
      case 'FOUND_REPORT': {
        const row = await db.foundReport.findUnique({
          where: { id: targetId },
          select: { reporterId: true },
        });
        return row?.reporterId ?? null;
      }
    }
  }

  // ---------- mapping ----------

  /** One query per target type present on the page; deleted targets are simply absent. */
  private async loadTargets(rows: ReportRow[]): Promise<TargetMap> {
    const ids = new Map<ReportTargetType, Set<string>>();
    for (const r of rows) {
      const set = ids.get(r.targetType) ?? new Set<string>();
      set.add(r.targetId);
      ids.set(r.targetType, set);
    }
    const map: TargetMap = new Map();
    const userSelect = { ...this.users.publicSelect, status: true } as const;

    const postIds = [...(ids.get('POST') ?? [])];
    if (postIds.length) {
      const posts = await this.prisma.post.findMany({
        where: { id: { in: postIds } },
        select: {
          id: true,
          caption: true,
          hiddenAt: true,
          author: { select: this.users.publicSelect },
        },
      });
      for (const p of posts) {
        map.set(targetKey('POST', p.id), {
          excerpt: excerpt(p.caption),
          user: this.users.toPublicDto(p.author),
          hidden: p.hiddenAt !== null || p.author.status === 'SUSPENDED',
        });
      }
    }

    const commentIds = [...(ids.get('COMMENT') ?? [])];
    if (commentIds.length) {
      const comments = await this.prisma.comment.findMany({
        where: { id: { in: commentIds } },
        select: {
          id: true,
          body: true,
          hiddenAt: true,
          author: { select: this.users.publicSelect },
        },
      });
      for (const c of comments) {
        map.set(targetKey('COMMENT', c.id), {
          excerpt: excerpt(c.body),
          user: this.users.toPublicDto(c.author),
          hidden: c.hiddenAt !== null || c.author.status === 'SUSPENDED',
        });
      }
    }

    const userIds = [...(ids.get('USER') ?? [])];
    if (userIds.length) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: userSelect,
      });
      for (const u of users) {
        map.set(targetKey('USER', u.id), {
          excerpt: excerpt(u.displayName),
          user: this.users.toPublicDto(u),
          hidden: u.status === 'SUSPENDED',
        });
      }
    }

    const animalIds = [...(ids.get('ANIMAL') ?? [])];
    if (animalIds.length) {
      const animals = await this.prisma.animal.findMany({
        where: { id: { in: animalIds } },
        select: { id: true, name: true, owner: { select: userSelect } },
      });
      for (const a of animals) {
        map.set(targetKey('ANIMAL', a.id), {
          excerpt: excerpt(a.name),
          user: this.users.toPublicDto(a.owner),
          hidden: a.owner.status === 'SUSPENDED',
        });
      }
    }
    const alertIds = [...(ids.get('ALERT') ?? [])];
    if (alertIds.length) {
      const alerts = await this.prisma.lostAlert.findMany({
        where: { id: { in: alertIds } },
        select: {
          id: true,
          status: true,
          description: true,
          animal: { select: { name: true } },
          owner: { select: userSelect },
        },
      });
      for (const a of alerts) {
        map.set(targetKey('ALERT', a.id), {
          excerpt: excerpt(joinExcerpt(a.animal.name, a.description)),
          user: this.users.toPublicDto(a.owner),
          // No longer live (cancelled, found or taken down): nothing left to hide.
          hidden: a.status !== 'ACTIVE' || a.owner.status === 'SUSPENDED',
        });
      }
    }

    const sightingIds = [...(ids.get('SIGHTING') ?? [])];
    if (sightingIds.length) {
      const sightings = await this.prisma.sighting.findMany({
        where: { id: { in: sightingIds } },
        select: {
          id: true,
          note: true,
          alert: { select: { animal: { select: { name: true } } } },
          reporter: { select: userSelect },
        },
      });
      for (const s of sightings) {
        map.set(targetKey('SIGHTING', s.id), {
          excerpt: excerpt(joinExcerpt(s.alert.animal.name, s.note)),
          user: s.reporter ? this.users.toPublicDto(s.reporter) : null,
          hidden: s.reporter?.status === 'SUSPENDED',
        });
      }
    }

    const foundIds = [...(ids.get('FOUND_REPORT') ?? [])];
    if (foundIds.length) {
      const reports = await this.prisma.foundReport.findMany({
        where: { id: { in: foundIds } },
        select: {
          id: true,
          status: true,
          species: true,
          note: true,
          reporter: { select: userSelect },
        },
      });
      for (const f of reports) {
        map.set(targetKey('FOUND_REPORT', f.id), {
          excerpt: excerpt(joinExcerpt(f.species, f.note)),
          user: this.users.toPublicDto(f.reporter),
          hidden: f.status !== 'OPEN' || f.reporter.status === 'SUSPENDED',
        });
      }
    }
    return map;
  }

  private toDto(row: ReportRow, targets: TargetMap): ReportDto {
    return {
      id: row.id,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      details: row.details,
      status: row.status,
      reporter: this.users.toPublicDto(row.reporter),
      target: targets.get(targetKey(row.targetType, row.targetId)) ?? null,
      resolution: row.resolution,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

function reportNotFound() {
  return new AppError(
    MODERATION_ERROR_CODES.REPORT_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Report not found',
  );
}

/** "Pintas — Recompensa suspeita" (the text part is optional). */
function joinExcerpt(name: string, text: string | null): string {
  return text?.trim() ? `${name} — ${text}` : name;
}

function anonymousSighting() {
  return new AppError(
    COMMON_ERROR_CODES.VALIDATION_ERROR,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Cannot report an anonymous sighting',
    [{ field: 'targetId', constraints: ['anonymousSighting'] }],
  );
}

function invalidAction(message: string) {
  return new AppError(INVALID_ACTION, HttpStatus.UNPROCESSABLE_ENTITY, message);
}

function targetGone() {
  return invalidAction(
    'The reported content no longer exists; dismiss instead',
  );
}
