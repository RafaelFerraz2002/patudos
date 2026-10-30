import { Injectable } from '@nestjs/common';
import { type CursorPage } from '@patudos/shared';
import { afterResponse } from '../common/after-response.js';
import {
  type CursorQueryDto,
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import { toMessageDto } from './conversation.mapper.js';
import {
  conversationNotFound,
  ConversationsService,
} from './conversations.service.js';
import { type MessageDto } from './dto/chat.dto.js';

/** Characters of the message body shown in the push notification. */
const PREVIEW_LENGTH = 80;

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
  ) {}

  /** Newest first. Fetching marks the counterpart's unread messages as read. */
  async list(
    callerId: string,
    conversationId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<MessageDto>> {
    await this.conversations.findMineOrThrow(callerId, conversationId);
    await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: callerId }, readAt: null },
      data: { readAt: new Date() },
    });
    const rows = await this.prisma.message.findMany({
      where: { conversationId, ...cursorWhere(decodeCursor(query.cursor)) },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
    });
    return toPage(rows, query.limit, toMessageDto);
  }

  /** 404 when the counterpart account is gone; the recipient is notified after the response. */
  async send(
    callerId: string,
    conversationId: string,
    body: string,
  ): Promise<MessageDto> {
    const conv = await this.conversations.findMineOrThrow(
      callerId,
      conversationId,
    );
    if (!conv.otherUserId) throw conversationNotFound();
    const recipientId =
      conv.ownerId === callerId ? conv.otherUserId : conv.ownerId;

    const message = await this.prisma.$transaction(async (tx) => {
      const row = await tx.message.create({
        data: { conversationId, senderId: callerId, body },
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: row.createdAt },
      });
      return row;
    });

    afterResponse('message-sent', async () => {
      // The public name: a verified organization writes as the organization (decision 69).
      const sender = this.users.toPublicDto(
        await this.prisma.user.findUniqueOrThrow({
          where: { id: callerId },
          select: this.users.publicSelect,
        }),
      );
      await this.notifications.notifyUser(recipientId, 'MESSAGE', {
        conversationId,
        // Lets account deletion remove these previews from the recipient's inbox.
        fromUserId: callerId,
        fromName: sender.displayName,
        preview: body.slice(0, PREVIEW_LENGTH),
      });
    });
    return toMessageDto(message);
  }
}
