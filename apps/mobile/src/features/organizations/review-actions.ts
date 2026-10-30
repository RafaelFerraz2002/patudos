import {
  type AdminOrganization,
  adminOrganizationActionSchema,
  type AdminOrganizationActionBody,
} from '@patudos/shared';

export type ReviewAction = 'approve' | 'reject' | 'revoke';

/**
 * What an admin may do with a request: approve or reject one under review, revoke a verified
 * one (REJECT with a reason). Nothing on a rejected one (its owner resubmits) and nothing on
 * the admin's own organization (R7: another admin reviews it).
 */
export function reviewActions(org: AdminOrganization, meId: string): ReviewAction[] {
  if (org.requester.id === meId) return [];
  switch (org.verificationStatus) {
    case 'PENDING':
      return ['approve', 'reject'];
    case 'VERIFIED':
      return ['revoke'];
    case 'REJECTED':
      return [];
  }
}

/**
 * Body for the API, or null when a reject/revoke has no valid reason (10–500 characters).
 * Approving names the version on screen (`updatedAt`): if the owner edited the request since,
 * the API answers 409 ORG_CHANGED and the screen reloads it.
 */
export function reviewBody(
  action: ReviewAction,
  reason: string,
  org: Pick<AdminOrganization, 'updatedAt'>,
): AdminOrganizationActionBody | null {
  const body: AdminOrganizationActionBody =
    action === 'approve'
      ? { action: 'APPROVE', expectedUpdatedAt: org.updatedAt }
      : { action: 'REJECT', reason: reason.trim() };
  return adminOrganizationActionSchema.safeParse(body).success ? body : null;
}
