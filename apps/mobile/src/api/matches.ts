import { authedFetch } from './authed-fetch';

/** Either side of a match (alert owner or reporter) can hide it; both answer 204. */
export const matchesApi = {
  dismiss: (id: string) => authedFetch(`/v1/matches/${id}/dismiss`, { method: 'POST' }),
  restore: (id: string) => authedFetch(`/v1/matches/${id}/restore`, { method: 'POST' }),
};
