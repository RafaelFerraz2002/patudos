import {
  alertPageSchema,
  alertSchema,
  type AlertStatus,
  type CreateAlertBody,
  type CreateSightingBody,
  markAlertFoundResponseSchema,
  matchPageSchema,
  sightingPageSchema,
  sightingSchema,
  type UpdateAlertBody,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';
import { getApiBaseUrl } from './client';
import { fetchMaybeAuthed, type NearbyFeedParams, withQuery } from './posts';

export type NearbyParams = NearbyFeedParams;
export type SightingsOrder = 'createdAt' | 'seenAt';

export interface MarkFoundBody {
  createPost?: boolean;
  caption?: string;
}

const idempotent = (key: string) => ({ 'Idempotency-Key': key });

export const alertsApi = {
  /** `idemKey` is the outbox item id, so a replay after a lost response returns the same alert. */
  create: (body: CreateAlertBody, idemKey: string) =>
    authedFetch('/v1/alerts', {
      method: 'POST',
      body,
      headers: idempotent(idemKey),
      schema: alertSchema,
    }),
  get: (id: string) => fetchMaybeAuthed(`/v1/alerts/${id}`, { schema: alertSchema }),
  nearby: ({ lat, lng, radiusKm, cursor }: NearbyParams) =>
    fetchMaybeAuthed(withQuery('/v1/alerts/nearby', { lat, lng, radiusKm, cursor }), {
      schema: alertPageSchema,
    }),
  mine: ({ status, cursor }: { status?: AlertStatus; cursor?: string } = {}) =>
    authedFetch(withQuery('/v1/me/alerts', { status, cursor }), { schema: alertPageSchema }),
  update: (id: string, body: UpdateAlertBody) =>
    authedFetch(`/v1/alerts/${id}`, { method: 'PATCH', body, schema: alertSchema }),
  markFound: (id: string, body: MarkFoundBody = {}) =>
    authedFetch(`/v1/alerts/${id}/found`, {
      method: 'POST',
      body: { ...body },
      schema: markAlertFoundResponseSchema,
    }),
  cancel: (id: string) =>
    authedFetch(`/v1/alerts/${id}/cancel`, { method: 'POST', schema: alertSchema }),
  sightings: (id: string, { cursor, order }: { cursor?: string; order?: SightingsOrder } = {}) =>
    fetchMaybeAuthed(withQuery(`/v1/alerts/${id}/sightings`, { cursor, order }), {
      schema: sightingPageSchema,
    }),
  addSighting: (id: string, body: CreateSightingBody, idemKey: string) =>
    authedFetch(`/v1/alerts/${id}/sightings`, {
      method: 'POST',
      body,
      headers: idempotent(idemKey),
      schema: sightingSchema,
    }),
  /** Owner only; dismissed matches are hidden unless `includeDismissed`. */
  matches: (id: string, cursor?: string, includeDismissed?: boolean) =>
    authedFetch(
      withQuery(`/v1/alerts/${id}/matches`, {
        cursor,
        includeDismissed: includeDismissed ? true : undefined,
      }),
      { schema: matchPageSchema },
    ),
  /** Owner only and needs the bearer token: download it with an Authorization header. */
  posterUrl: (id: string) => `${getApiBaseUrl()}/v1/alerts/${id}/poster.pdf`,
};
