import { type CreateReportBody, followerPageSchema } from '@patudos/shared';
import { z } from 'zod';
import { authedFetch } from './authed-fetch';

const createdReportSchema = z.object({ id: z.uuid(), status: z.string() });

/** Reports and blocks (any signed-in user). Admin review lives in api/admin.ts. */
export const moderationApi = {
  report: (body: CreateReportBody) =>
    authedFetch('/v1/reports', { method: 'POST', body, schema: createdReportSchema }),
  block: (userId: string) => authedFetch(`/v1/users/${userId}/block`, { method: 'POST' }),
  unblock: (userId: string) => authedFetch(`/v1/users/${userId}/block`, { method: 'DELETE' }),
  listBlocked: (cursor?: string) =>
    authedFetch(`/v1/me/blocks${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, {
      schema: followerPageSchema,
    }),
};
