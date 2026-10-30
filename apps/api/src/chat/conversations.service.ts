import { HttpStatus, Injectable } from '@nestjs/common';
import { CHAT_ERROR_CODES, type CursorPage } from '@patudos/shared';
import { isUUID } from 'class-validator';
import { AlertsService } from '../alerts/alerts.service.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import {
  type CursorQueryDto,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { FoundService } from '../found/found.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { toPhotoDto } from '../media/photo.mapper.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UsersService } from '../users/users.service.js';
import {
  type ConversationContext,
  conversationInclude,
  type ConversationRow,
  toConversationDto,
} from './conversation.mapper.js';
import {
  type ConversationDto,
  type CreateConversationDto,
  type UpdateSharingDto,
} from './dto/chat.dto.js';

export function conversationNotFound(): AppError {
  return new AppError(
    CHAT_ERROR_CODES.CONVERSATION_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Conversation not found',
  );
}

function contextNotFound(): AppError {
  return new AppError(
    CHAT_ERROR_CODES.CONTEXT_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Conversation context not found',
  );
}

/** The stored key of a conversation to start: (contextType, contextId, otherUserId) + its owner. */
interface StartTarget {
  contextType: 'ALERT' | 'FOUND_REPORT' | 'QR_SCAN';
  contextId: string;
  ownerId: string;
  otherUserId: string;
}

/** The columns access checks need. */
export interface ConversationAccess {
  id: string;
  ownerId: string;
  otherUserId: string | null;
}

/** Conversation photos: the first READY photo of the alert / found report / scanned animal. */
const contextPhotos = {
  include: { photo: true },
  orderBy: { position: 'asc' },
} as const;

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly blocks: BlocksService,
    private readonly alerts: AlertsService,
    private readonly found: FoundService,
  ) {}

  // ---------- access ----------

  /**
   * The conversation if `callerId` is one of its two parties and neither blocked the
   * other; anything else (unknown id, third party, blocked) is 404 CONVERSATION_NOT_FOUND.
   */
  async findMineOrThrow(
    callerId: string,
    id: string,
  ): Promise<ConversationAccess> {
    if (!isUUID(id)) throw conversationNotFound();
    const row = await this.prisma.conversation.findFirst({
      where: { id, OR: [{ ownerId: callerId }, { otherUserId: callerId }] },
      select: { id: true, ownerId: true, otherUserId: true },
    });
    if (!row) throw conversationNotFound();
    if (
      row.otherUserId &&
      (await this.blocks.isBlockedEitherWay(row.ownerId, row.otherUserId))
    )
      throw conversationNotFound();
    return row;
  }

  // ---------- commands ----------

  /**
   * Starts (or reopens) a conversation. Usually called by the party who is not the context
   * owner; the animal / alert owner can also start one from a signed-in QR find (`QR_SCAN`)
   * or sighting (`SIGHTING`), which resolves to the same key the other side would create, so
   * both directions land in one conversation. Returns the existing conversation for the key —
   * or a linked one between the same two people: the other side of a non-dismissed match
   * (ALERT ↔ FOUND_REPORT), or a signed-in collar find that became a HAVE_IT sighting on the
   * animal's alert (QR_SCAN ↔ ALERT) — with `created: false`.
   */
  async start(
    callerId: string,
    dto: CreateConversationDto,
  ): Promise<{ conversation: ConversationDto; created: boolean }> {
    const target = await this.resolveStart(callerId, dto);
    if (target.ownerId === target.otherUserId) {
      throw new AppError(
        CHAT_ERROR_CODES.CANNOT_CHAT_WITH_SELF,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'You cannot start a conversation about your own post',
      );
    }
    const key = {
      contextType: target.contextType,
      contextId: target.contextId,
      otherUserId: target.otherUserId,
    };
    const existing =
      (await this.prisma.conversation.findUnique({
        where: { contextType_contextId_otherUserId: key },
        select: { id: true },
      })) ??
      (await this.findLinkedByMatch(target)) ??
      (await this.findLinkedByScan(target));
    if (existing)
      return {
        conversation: await this.get(callerId, existing.id),
        created: false,
      };
    try {
      const row = await this.prisma.conversation.create({
        data: { ...key, ownerId: target.ownerId },
        select: { id: true },
      });
      return { conversation: await this.get(callerId, row.id), created: true };
    } catch (err) {
      // A concurrent start won the race: return theirs.
      if (uniqueViolation(err) === null) throw err;
      const row = await this.prisma.conversation.findUniqueOrThrow({
        where: { contextType_contextId_otherUserId: key },
        select: { id: true },
      });
      return { conversation: await this.get(callerId, row.id), created: false };
    }
  }

  async updateSharing(
    callerId: string,
    id: string,
    dto: UpdateSharingDto,
  ): Promise<ConversationDto> {
    const conv = await this.findMineOrThrow(callerId, id);
    const data: Prisma.ConversationUpdateInput =
      conv.ownerId === callerId
        ? { ownerSharesPhone: dto.phone, ownerSharesEmail: dto.email }
        : { otherSharesPhone: dto.phone, otherSharesEmail: dto.email };
    await this.prisma.conversation.update({ where: { id }, data });
    return this.get(callerId, id);
  }

  // ---------- reads ----------

  async get(callerId: string, id: string): Promise<ConversationDto> {
    await this.findMineOrThrow(callerId, id);
    const row = await this.prisma.conversation.findUniqueOrThrow({
      where: { id },
      include: conversationInclude(this.users, callerId),
    });
    const [dto] = await this.toDtos([row], callerId);
    return dto!;
  }

  /**
   * The caller's conversations (either side) by latest activity,
   * `COALESCE(lastMessageAt, createdAt) DESC, id DESC`, hiding counterparts blocked either
   * way. The cursor carries the coalesced timestamp in its `createdAt` slot.
   */
  async list(
    callerId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<ConversationDto>> {
    const key = decodeCursor(query.cursor);
    const hidden = await this.blocks.hiddenUserIds(callerId);
    // Dates go as ISO text converted to the column type (timestamp without time zone, UTC).
    const cursorSql = key
      ? Prisma.sql`AND (COALESCE(c."lastMessageAt", c."createdAt"), c.id) < (
          (${key.createdAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),
          ${key.id}::uuid)`
      : Prisma.empty;
    const ids = await this.prisma.$queryRaw<{ id: string; sortAt: Date }[]>`
      SELECT c.id, COALESCE(c."lastMessageAt", c."createdAt") AS "sortAt"
      FROM "Conversation" c
      WHERE (c."ownerId" = ${callerId}::uuid OR c."otherUserId" = ${callerId}::uuid)
        AND COALESCE(
              (CASE WHEN c."ownerId" = ${callerId}::uuid THEN c."otherUserId" ELSE c."ownerId" END)::text,
              ''
            ) <> ALL(${hidden}::text[])
        ${cursorSql}
      ORDER BY "sortAt" DESC, c.id DESC
      LIMIT ${query.limit + 1}`;
    const rows = await this.prisma.conversation.findMany({
      where: { id: { in: ids.map((r) => r.id) } },
      include: conversationInclude(this.users, callerId),
    });
    const dtos = new Map(
      (await this.toDtos(rows, callerId)).map((d) => [d.id, d]),
    );
    return toPage(
      ids.flatMap((r) => {
        const dto = dtos.get(r.id);
        return dto ? [{ createdAt: r.sortAt, id: r.id, dto }] : [];
      }),
      query.limit,
      (r) => r.dto,
    );
  }

  // ---------- helpers ----------

  /**
   * The stored key + owner of the conversation `callerId` asks for, if they may start it;
   * otherwise 404 CONTEXT_NOT_FOUND (unknown, not visible, someone else's record, blocked).
   */
  private async resolveStart(
    callerId: string,
    dto: CreateConversationDto,
  ): Promise<StartTarget> {
    try {
      switch (dto.contextType) {
        case 'ALERT': {
          const alert = await this.alerts.findVisibleOrThrow(
            dto.contextId,
            callerId,
          );
          return {
            contextType: 'ALERT',
            contextId: alert.id,
            ownerId: alert.ownerId,
            otherUserId: callerId,
          };
        }
        case 'FOUND_REPORT': {
          const report = await this.found.get(dto.contextId, callerId);
          return {
            contextType: 'FOUND_REPORT',
            contextId: report.id,
            ownerId: report.reporter.id,
            otherUserId: callerId,
          };
        }
        case 'QR_SCAN':
          return await this.resolveQrScan(callerId, dto.contextId);
        case 'SIGHTING':
          return await this.resolveSighting(callerId, dto.contextId);
      }
    } catch (err) {
      // The services' "visible or throw" already apply status and block rules.
      if (err instanceof AppError && err.getStatus() === 404)
        throw contextNotFound();
      throw err;
    }
  }

  /**
   * contextId = a QrScan: the scanner's own find (they reach the animal owner) or a signed-in
   * find of the caller's animal (the owner answers the scanner). Only someone who actually
   * read the collar QR can reach the owner, and never while one blocked the other.
   */
  private async resolveQrScan(
    callerId: string,
    scanId: string,
  ): Promise<StartTarget> {
    const scan = isUUID(scanId)
      ? await this.prisma.qrScan.findFirst({
          where: {
            id: scanId,
            OR: [{ scannerId: callerId }, { animal: { ownerId: callerId } }],
          },
          select: { scannerId: true, animal: { select: { ownerId: true } } },
        })
      : null;
    if (!scan) throw contextNotFound();
    const ownerId = scan.animal.ownerId;
    // The owner's own reading of the collar is answered by CANNOT_CHAT_WITH_SELF.
    const otherUserId = scan.scannerId;
    // An anonymous find has nobody to talk to.
    if (!otherUserId) throw contextNotFound();
    await this.assertNotBlocked(ownerId, otherUserId);
    return { contextType: 'QR_SCAN', contextId: scanId, ownerId, otherUserId };
  }

  /**
   * contextId = a signed-in sighting on the caller's alert → the ALERT conversation, or the
   * QR_SCAN one when the sighting is the HAVE_IT of a collar find (the scanner reaches the
   * owner from /q/<token> with that key).
   */
  private async resolveSighting(
    callerId: string,
    sightingId: string,
  ): Promise<StartTarget> {
    const sighting = isUUID(sightingId)
      ? await this.prisma.sighting.findFirst({
          where: {
            id: sightingId,
            reporterId: { not: null },
            alert: { ownerId: callerId },
          },
          select: { alertId: true, reporterId: true },
        })
      : null;
    if (!sighting?.reporterId) throw contextNotFound();
    await this.assertNotBlocked(callerId, sighting.reporterId);
    const scan = await this.prisma.qrScan.findFirst({
      where: { sightingId, scannerId: sighting.reporterId },
      select: { id: true },
    });
    if (scan)
      return {
        contextType: 'QR_SCAN',
        contextId: scan.id,
        ownerId: callerId,
        otherUserId: sighting.reporterId,
      };
    return {
      contextType: 'ALERT',
      contextId: sighting.alertId,
      ownerId: callerId,
      otherUserId: sighting.reporterId,
    };
  }

  private async assertNotBlocked(a: string, b: string): Promise<void> {
    if (a !== b && (await this.blocks.isBlockedEitherWay(a, b)))
      throw contextNotFound();
  }

  /**
   * After a match the owner tends to open the found report and the finder the alert: the
   * conversation the same two people already have about the other side of a non-dismissed
   * match between this alert and found report (the parties are swapped there).
   */
  private async findLinkedByMatch(
    target: StartTarget,
  ): Promise<{ id: string } | null> {
    const { contextType, contextId, ownerId, otherUserId } = target;
    if (contextType === 'QR_SCAN') return null;
    const linkedIds =
      contextType === 'ALERT'
        ? (
            await this.prisma.match.findMany({
              where: {
                alertId: contextId,
                dismissedAt: null,
                foundReport: { reporterId: otherUserId },
              },
              select: { foundReportId: true },
            })
          ).map((m) => m.foundReportId)
        : (
            await this.prisma.match.findMany({
              where: {
                foundReportId: contextId,
                dismissedAt: null,
                alert: { ownerId: otherUserId },
              },
              select: { alertId: true },
            })
          ).map((m) => m.alertId);
    if (linkedIds.length === 0) return null;
    return this.prisma.conversation.findFirst({
      where: {
        contextType: contextType === 'ALERT' ? 'FOUND_REPORT' : 'ALERT',
        contextId: { in: linkedIds },
        ownerId: otherUserId,
        otherUserId: ownerId,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
  }

  /**
   * A signed-in collar find on an animal with an ACTIVE alert also files a HAVE_IT sighting
   * there, so the same two people can reach each other through the scan (QR_SCAN) or the
   * alert (ALERT): reuse the conversation they already have on the other key. Same parties
   * on both sides (owner = animal/alert owner, other = scanner).
   */
  private async findLinkedByScan(
    target: StartTarget,
  ): Promise<{ id: string } | null> {
    const { contextType, contextId, ownerId, otherUserId } = target;
    if (contextType === 'FOUND_REPORT') return null;
    if (contextType === 'QR_SCAN') {
      const scan = await this.prisma.qrScan.findUnique({
        where: { id: contextId },
        select: { sightingId: true },
      });
      if (!scan?.sightingId) return null;
      const sighting = await this.prisma.sighting.findUnique({
        where: { id: scan.sightingId },
        select: { alertId: true },
      });
      if (!sighting) return null;
      return this.prisma.conversation.findFirst({
        where: {
          contextType: 'ALERT',
          contextId: sighting.alertId,
          ownerId,
          otherUserId,
        },
        select: { id: true },
      });
    }
    const sightingIds = (
      await this.prisma.sighting.findMany({
        where: { alertId: contextId, reporterId: otherUserId, kind: 'HAVE_IT' },
        select: { id: true },
      })
    ).map((s) => s.id);
    if (sightingIds.length === 0) return null;
    const scanIds = (
      await this.prisma.qrScan.findMany({
        where: { sightingId: { in: sightingIds }, scannerId: otherUserId },
        select: { id: true },
      })
    ).map((s) => s.id);
    if (scanIds.length === 0) return null;
    return this.prisma.conversation.findFirst({
      where: {
        contextType: 'QR_SCAN',
        contextId: { in: scanIds },
        ownerId,
        otherUserId,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
  }

  /** Maps rows, reading every context (title + thumb) in one query per context type. */
  private async toDtos(
    rows: ConversationRow[],
    callerId: string,
  ): Promise<ConversationDto[]> {
    const contexts = await this.readContexts(rows);
    return rows.map((row) =>
      toConversationDto(row, {
        callerId,
        users: this.users,
        context: contexts.get(row.contextId) ?? { title: '', thumb: null },
      }),
    );
  }

  /** Title/thumb per context id. Not filtered by visibility: a resolved alert keeps its chat. */
  private async readContexts(
    rows: ConversationRow[],
  ): Promise<Map<string, ConversationContext>> {
    const idsOf = (type: ConversationRow['contextType']) =>
      rows.filter((r) => r.contextType === type).map((r) => r.contextId);
    const alertIds = idsOf('ALERT');
    const foundIds = idsOf('FOUND_REPORT');
    const scanIds = idsOf('QR_SCAN');
    const [alerts, reports, scans] = await Promise.all([
      alertIds.length
        ? this.prisma.lostAlert.findMany({
            where: { id: { in: alertIds } },
            select: {
              id: true,
              animal: { select: { name: true } },
              photos: contextPhotos,
            },
          })
        : [],
      foundIds.length
        ? this.prisma.foundReport.findMany({
            where: { id: { in: foundIds } },
            select: { id: true, species: true, photos: contextPhotos },
          })
        : [],
      scanIds.length
        ? this.prisma.qrScan.findMany({
            where: { id: { in: scanIds } },
            select: {
              id: true,
              animal: { select: { name: true, photos: contextPhotos } },
            },
          })
        : [],
    ]);
    const thumb = (photos: { photo: Parameters<typeof toPhotoDto>[0] }[]) => {
      for (const p of photos) {
        const dto = toPhotoDto(p.photo, this.storage);
        if (dto) return dto.thumb;
      }
      return null;
    };
    const map = new Map<string, ConversationContext>();
    for (const a of alerts)
      map.set(a.id, { title: a.animal.name, thumb: thumb(a.photos) });
    for (const r of reports)
      map.set(r.id, { title: r.species, thumb: thumb(r.photos) });
    for (const q of scans)
      map.set(q.id, { title: q.animal.name, thumb: thumb(q.animal.photos) });
    return map;
  }
}
