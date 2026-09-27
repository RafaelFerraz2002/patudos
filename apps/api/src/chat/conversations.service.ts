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
   * Called by the party who is not the context owner. Returns the existing conversation
   * for (context, caller) when there is one (`created: false`).
   */
  async start(
    callerId: string,
    dto: CreateConversationDto,
  ): Promise<{ conversation: ConversationDto; created: boolean }> {
    const ownerId = await this.contextOwner(callerId, dto);
    if (ownerId === callerId) {
      throw new AppError(
        CHAT_ERROR_CODES.CANNOT_CHAT_WITH_SELF,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'You cannot start a conversation about your own post',
      );
    }
    const key = {
      contextType: dto.contextType,
      contextId: dto.contextId,
      otherUserId: callerId,
    };
    const existing = await this.prisma.conversation.findUnique({
      where: { contextType_contextId_otherUserId: key },
      select: { id: true },
    });
    if (existing)
      return {
        conversation: await this.get(callerId, existing.id),
        created: false,
      };
    try {
      const row = await this.prisma.conversation.create({
        data: { ...key, ownerId },
        select: { id: true },
      });
      return { conversation: await this.get(callerId, row.id), created: true };
    } catch (err) {
      // A concurrent start won the race: return theirs.
      if (!uniqueViolation(err)) throw err;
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

  /** Owner of the context if the caller may see it; otherwise 404 CONTEXT_NOT_FOUND. */
  private async contextOwner(
    callerId: string,
    dto: CreateConversationDto,
  ): Promise<string> {
    try {
      if (dto.contextType === 'ALERT') {
        const alert = await this.alerts.findVisibleOrThrow(
          dto.contextId,
          callerId,
        );
        return alert.ownerId;
      }
      if (dto.contextType === 'QR_SCAN') {
        // contextId = one of the caller's own finds (QrScan): only someone who actually read
        // the collar QR can reach the owner, and never while one blocked the other.
        const scan = isUUID(dto.contextId)
          ? await this.prisma.qrScan.findFirst({
              where: { id: dto.contextId, scannerId: callerId },
              select: { animal: { select: { ownerId: true } } },
            })
          : null;
        if (!scan) throw contextNotFound();
        const ownerId = scan.animal.ownerId;
        if (
          ownerId !== callerId &&
          (await this.blocks.isBlockedEitherWay(ownerId, callerId))
        )
          throw contextNotFound();
        return ownerId;
      }
      const report = await this.found.get(dto.contextId, callerId);
      return report.reporter.id;
    } catch (err) {
      // The services' "visible or throw" already apply status and block rules.
      if (err instanceof AppError && err.getStatus() === 404)
        throw contextNotFound();
      throw err;
    }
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
