import { type Prisma } from '../generated/prisma/client.js';
import { type PhotoVariantDto } from '../media/photo.mapper.js';
import { type UsersService } from '../users/users.service.js';
import {
  type ConversationDto,
  type MessageDto,
  type SharingDto,
  type ContactsDto,
} from './dto/chat.dto.js';

/** Include every conversation read uses; `_count.messages` is the caller's unread count. */
export function conversationInclude(users: UsersService, callerId: string) {
  const person = {
    select: { ...users.publicSelect, phone: true, email: true, status: true },
  };
  return {
    owner: person,
    otherUser: person,
    messages: {
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 1,
    },
    _count: {
      select: {
        messages: { where: { readAt: null, senderId: { not: callerId } } },
      },
    },
  } satisfies Prisma.ConversationInclude;
}

export type ConversationRow = Prisma.ConversationGetPayload<{
  include: ReturnType<typeof conversationInclude>;
}>;

interface Contacts {
  phone: string | null;
  email: string;
}

/** The fields `contactsFor` / `sharingFor` read. */
export interface ContactsRow {
  ownerId: string;
  ownerSharesPhone: boolean;
  ownerSharesEmail: boolean;
  otherSharesPhone: boolean;
  otherSharesEmail: boolean;
  owner: Contacts;
  /** Null once the other party deleted their account. */
  otherUser: Contacts | null;
}

/**
 * The counterpart's phone/email as `callerId` may see them: each one only when the
 * counterpart switched on sharing for that field in this conversation (PLAN §2).
 */
export function contactsFor(row: ContactsRow, callerId: string): ContactsDto {
  const callerIsOwner = row.ownerId === callerId;
  const counterpart = callerIsOwner ? row.otherUser : row.owner;
  const sharesPhone = callerIsOwner
    ? row.otherSharesPhone
    : row.ownerSharesPhone;
  const sharesEmail = callerIsOwner
    ? row.otherSharesEmail
    : row.ownerSharesEmail;
  return {
    phone: counterpart && sharesPhone ? counterpart.phone : null,
    email: counterpart && sharesEmail ? counterpart.email : null,
  };
}

/** The caller's own sharing flags. */
export function sharingFor(row: ContactsRow, callerId: string): SharingDto {
  return row.ownerId === callerId
    ? { phone: row.ownerSharesPhone, email: row.ownerSharesEmail }
    : { phone: row.otherSharesPhone, email: row.otherSharesEmail };
}

export interface MessageRow {
  id: string;
  conversationId: string;
  /** Messages of deleted accounts are erased with them, so this is set on every row we map. */
  senderId: string | null;
  body: string;
  createdAt: Date;
  readAt: Date | null;
}

export function toMessageDto(m: MessageRow): MessageDto {
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId ?? '',
    body: m.body,
    createdAt: m.createdAt.toISOString(),
    readAt: m.readAt?.toISOString() ?? null,
  };
}

export interface ConversationContext {
  /** Animal name (alert) or species code (found report). */
  title: string;
  thumb: PhotoVariantDto | null;
}

export interface ConversationMapContext {
  callerId: string;
  users: UsersService;
  context: ConversationContext;
}

export function toConversationDto(
  row: ConversationRow,
  ctx: ConversationMapContext,
): ConversationDto {
  const counterpart = row.ownerId === ctx.callerId ? row.otherUser : row.owner;
  const last = row.messages[0];
  return {
    id: row.id,
    contextType: row.contextType,
    contextId: row.contextId,
    contextTitle: ctx.context.title,
    contextThumb: ctx.context.thumb,
    other: counterpart
      ? {
          ...ctx.users.toPublicDto(counterpart),
          suspended: counterpart.status === 'SUSPENDED',
        }
      : null,
    otherContacts: contactsFor(row, ctx.callerId),
    mySharing: sharingFor(row, ctx.callerId),
    lastMessage: last ? toMessageDto(last) : null,
    unreadCount: row._count.messages,
    lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
