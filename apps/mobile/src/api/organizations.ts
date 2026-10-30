import {
  foundReportPageSchema,
  type OrganizationInput,
  type OrganizationPatch,
  ownOrganizationSchema,
  publicOrganizationSchema,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';
import { fetchMaybeAuthed, withQuery } from './posts';

const slugPath = (slug: string) => `/v1/organizations/${encodeURIComponent(slug)}`;

/** The signed-in account's own organization (404 ORG_NOT_FOUND when it has none). */
export const myOrganizationApi = {
  get: () => authedFetch('/v1/me/organization', { schema: ownOrganizationSchema }),
  create: (body: OrganizationInput) =>
    authedFetch('/v1/me/organization', {
      method: 'POST',
      body,
      schema: ownOrganizationSchema,
    }),
  update: (body: OrganizationPatch) =>
    authedFetch('/v1/me/organization', {
      method: 'PATCH',
      body,
      schema: ownOrganizationSchema,
    }),
  /** Withdraws the request / stops being an organization (204). */
  remove: () => authedFetch('/v1/me/organization', { method: 'DELETE' }),
};

/**
 * Public profile of a verified organization. With a session the API hides organizations that
 * blocked me or that I blocked (404), so the token goes along whenever there is one.
 */
export const organizationsApi = {
  get: (slug: string) => fetchMaybeAuthed(slugPath(slug), { schema: publicOrganizationSchema }),
  foundReports: (slug: string, cursor?: string) =>
    fetchMaybeAuthed(withQuery(`${slugPath(slug)}/found-reports`, { cursor }), {
      schema: foundReportPageSchema,
    }),
};
