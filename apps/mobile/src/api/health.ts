import {
  type CreateHealthEntryBody,
  healthEntryPageSchema,
  healthEntrySchema,
  type HealthEntryType,
  type UpdateHealthEntryBody,
  upcomingHealthPageSchema,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';

const enc = encodeURIComponent;

/** `?a=1&b=2`, repeating keys whose value is an array; undefined values are skipped. */
function query(params: Record<string, string | number | readonly string[] | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) parts.push(`${enc(key)}=${enc(String(v))}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export interface HealthListParams {
  types?: readonly HealthEntryType[];
  cursor?: string;
  limit?: number;
}

/**
 * Health booklet ("Saúde"). Owner-only: every call carries the bearer and anyone else gets 404
 * (`ANIMAL_NOT_FOUND` / `HEALTH_ENTRY_NOT_FOUND`). Dates are `YYYY-MM-DD` strings both ways.
 */
export const healthApi = {
  /** History, newest event first (`date DESC, id DESC`). */
  list: (animalId: string, params: HealthListParams = {}) =>
    authedFetch(
      `/v1/animals/${enc(animalId)}/health${query({
        type: params.types && params.types.length > 0 ? params.types : undefined,
        cursor: params.cursor,
        limit: params.limit,
      })}`,
      { schema: healthEntryPageSchema },
    ),
  get: (animalId: string, entryId: string) =>
    authedFetch(`/v1/animals/${enc(animalId)}/health/${enc(entryId)}`, {
      schema: healthEntrySchema,
    }),
  create: (animalId: string, body: CreateHealthEntryBody) =>
    authedFetch(`/v1/animals/${enc(animalId)}/health`, {
      method: 'POST',
      body,
      schema: healthEntrySchema,
    }),
  update: (animalId: string, entryId: string, body: UpdateHealthEntryBody) =>
    authedFetch(`/v1/animals/${enc(animalId)}/health/${enc(entryId)}`, {
      method: 'PATCH',
      body,
      schema: healthEntrySchema,
    }),
  remove: (animalId: string, entryId: string) =>
    authedFetch(`/v1/animals/${enc(animalId)}/health/${enc(entryId)}`, { method: 'DELETE' }),
  /** Pending entries of all my animals (or of one), `nextDueAt ASC, id ASC`. */
  upcoming: (params: { animalId?: string; cursor?: string; limit?: number } = {}) =>
    authedFetch(`/v1/me/health/upcoming${query(params)}`, { schema: upcomingHealthPageSchema }),
};
