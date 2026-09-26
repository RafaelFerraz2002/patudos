import {
  conversationPageSchema,
  conversationSchema,
  type CreateConversationBody,
  messagePageSchema,
  messageSchema,
  type SendMessageBody,
  type UpdateSharingBody,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';
import { withQuery } from './posts';

export const chatApi = {
  /** Creates the conversation (201) or returns the existing one for this context (200). */
  start: (body: CreateConversationBody) =>
    authedFetch('/v1/conversations', { method: 'POST', body, schema: conversationSchema }),
  list: (cursor?: string) =>
    authedFetch(withQuery('/v1/conversations', { cursor }), { schema: conversationPageSchema }),
  get: (id: string) => authedFetch(`/v1/conversations/${id}`, { schema: conversationSchema }),
  messages: (id: string, cursor?: string) =>
    authedFetch(withQuery(`/v1/conversations/${id}/messages`, { cursor }), {
      schema: messagePageSchema,
    }),
  send: (id: string, body: SendMessageBody) =>
    authedFetch(`/v1/conversations/${id}/messages`, {
      method: 'POST',
      body,
      schema: messageSchema,
    }),
  setSharing: (id: string, body: UpdateSharingBody) =>
    authedFetch(`/v1/conversations/${id}/sharing`, {
      method: 'PATCH',
      body,
      schema: conversationSchema,
    }),
};
