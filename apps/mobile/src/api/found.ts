import {
  type CreateFoundReportBody,
  createFoundReportResponseSchema,
  foundReportPageSchema,
  foundReportSchema,
  type FoundReportStatus,
  matchPageSchema,
  type UpdateFoundReportBody,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';
import { fetchMaybeAuthed, type NearbyFeedParams, withQuery } from './posts';

export const foundApi = {
  /** Returns the report plus the matches computed synchronously; `idemKey` = outbox item id. */
  create: (body: CreateFoundReportBody, idemKey: string) =>
    authedFetch('/v1/found-reports', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': idemKey },
      schema: createFoundReportResponseSchema,
    }),
  get: (id: string) => fetchMaybeAuthed(`/v1/found-reports/${id}`, { schema: foundReportSchema }),
  nearby: ({ lat, lng, radiusKm, cursor }: NearbyFeedParams) =>
    fetchMaybeAuthed(withQuery('/v1/found-reports/nearby', { lat, lng, radiusKm, cursor }), {
      schema: foundReportPageSchema,
    }),
  mine: ({ status, cursor }: { status?: FoundReportStatus; cursor?: string } = {}) =>
    authedFetch(withQuery('/v1/me/found-reports', { status, cursor }), {
      schema: foundReportPageSchema,
    }),
  update: (id: string, body: UpdateFoundReportBody) =>
    authedFetch(`/v1/found-reports/${id}`, { method: 'PATCH', body, schema: foundReportSchema }),
  /** Reporter only; dismissed matches are hidden unless `includeDismissed`. */
  matches: (id: string, cursor?: string, includeDismissed?: boolean) =>
    authedFetch(
      withQuery(`/v1/found-reports/${id}/matches`, {
        cursor,
        includeDismissed: includeDismissed ? true : undefined,
      }),
      { schema: matchPageSchema },
    ),
};
