import { z } from 'zod';
import { CONVERSATION_CONTEXT } from '../enums.js';
import { photoVariantSchema } from './media.js';
import { cursorPageSchema } from './pagination.js';
import { publicUserSchema } from './users.js';

export const MESSAGE_MAX = 2000;

export const messageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  senderId: z.uuid(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
});
export type Message = z.infer<typeof messageSchema>;

/** The counterpart of a conversation: a public user, plus whether moderation suspended them. */
export const conversationCounterpartSchema = publicUserSchema.extend({
  /** Suspended account: the app warns and stops sending (no data, no payments). */
  suspended: z.boolean(),
});
export type ConversationCounterpart = z.infer<typeof conversationCounterpartSchema>;

export const conversationSchema = z.object({
  id: z.uuid(),
  contextType: z.enum(CONVERSATION_CONTEXT),
  contextId: z.uuid(),
  /** Animal name (alert, QR scan) or species label key (found report) for the list row. */
  contextTitle: z.string(),
  contextThumb: photoVariantSchema.nullable(),
  /** The counterpart; null when that account was deleted. */
  other: conversationCounterpartSchema.nullable(),
  /** Counterpart contacts, present only when they opted in for this conversation. */
  otherContacts: z.object({ phone: z.string().nullable(), email: z.string().nullable() }),
  mySharing: z.object({ phone: z.boolean(), email: z.boolean() }),
  lastMessage: messageSchema.nullable(),
  unreadCount: z.number().int(),
  lastMessageAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Conversation = z.infer<typeof conversationSchema>;
export const conversationPageSchema = cursorPageSchema(conversationSchema);
export const messagePageSchema = cursorPageSchema(messageSchema);

/**
 * Start (or reopen) a conversation about a context. `contextId` is the alert id (`ALERT`),
 * the found report id (`FOUND_REPORT`), a `QrScan` id (`QR_SCAN`: the caller's own find, or a
 * signed-in find of the caller's animal — the animal owner answering the scanner) or a
 * sighting id (`SIGHTING`: only the alert owner, about a signed-in reporter's sighting; stored
 * as the `ALERT` conversation the reporter would have started). Anything else is 404
 * CONTEXT_NOT_FOUND. Both directions land in the same conversation.
 */
export const createConversationBodySchema = z.object({
  contextType: z.enum(['ALERT', 'FOUND_REPORT', 'QR_SCAN', 'SIGHTING']),
  contextId: z.uuid(),
});
export type CreateConversationBody = z.input<typeof createConversationBodySchema>;
export const sendMessageBodySchema = z.object({ body: z.string().trim().min(1).max(MESSAGE_MAX) });
export type SendMessageBody = z.input<typeof sendMessageBodySchema>;
export const updateSharingBodySchema = z.object({
  phone: z.boolean().optional(),
  email: z.boolean().optional(),
});
export type UpdateSharingBody = z.input<typeof updateSharingBodySchema>;

export const CHAT_ERROR_CODES = {
  CONVERSATION_NOT_FOUND: 'CONVERSATION_NOT_FOUND',
  CANNOT_CHAT_WITH_SELF: 'CANNOT_CHAT_WITH_SELF',
  CONTEXT_NOT_FOUND: 'CONTEXT_NOT_FOUND',
} as const;
