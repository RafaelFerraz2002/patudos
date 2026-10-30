import {
  adminOrganizationPageSchema,
  adminOrganizationSchema,
  type AdminOrganizationActionBody,
  adminStatsSchema,
  type ORGANIZATION_VERIFICATION_STATUS,
  type REPORT_STATUSES,
  reportPageSchema,
  reportSchema,
  type ResolveReportBody,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';

export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type OrganizationStatus = (typeof ORGANIZATION_VERIFICATION_STATUS)[number];

export interface AdminReportsParams {
  status: ReportStatus;
  cursor?: string;
}

export interface AdminStatsParams {
  /** Lisbon calendar days, both included (`YYYY-MM-DD`). */
  from: string;
  to: string;
}

/** Report review — every endpoint requires the ADMIN role (403 FORBIDDEN otherwise). */
export const adminApi = {
  reports: ({ status, cursor }: AdminReportsParams) => {
    const query = new URLSearchParams({ status });
    if (cursor) query.set('cursor', cursor);
    return authedFetch(`/v1/admin/reports?${query.toString()}`, { schema: reportPageSchema });
  },
  report: (id: string) => authedFetch(`/v1/admin/reports/${id}`, { schema: reportSchema }),
  resolve: (id: string, body: ResolveReportBody) =>
    authedFetch(`/v1/admin/reports/${id}`, { method: 'PATCH', body, schema: reportSchema }),
  organizations: ({ status, cursor }: { status: OrganizationStatus; cursor?: string }) => {
    const query = new URLSearchParams({ status });
    if (cursor) query.set('cursor', cursor);
    return authedFetch(`/v1/admin/organizations?${query.toString()}`, {
      schema: adminOrganizationPageSchema,
    });
  },
  organization: (id: string) =>
    authedFetch(`/v1/admin/organizations/${id}`, { schema: adminOrganizationSchema }),
  /** Approve, or reject / revoke with a reason (never one's own organization: 403). */
  reviewOrganization: (id: string, body: AdminOrganizationActionBody) =>
    authedFetch(`/v1/admin/organizations/${id}`, {
      method: 'PATCH',
      body,
      schema: adminOrganizationSchema,
    }),
  /** Counts only (decision 192): alerts, sightings, found rate, active alerts and zones. */
  stats: ({ from, to }: AdminStatsParams) => {
    const query = new URLSearchParams({ from, to });
    return authedFetch(`/v1/admin/stats?${query.toString()}`, { schema: adminStatsSchema });
  },
};
