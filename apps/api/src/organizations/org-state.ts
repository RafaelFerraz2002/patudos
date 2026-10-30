import {
  type AdminOrganizationAction,
  type OrganizationKind,
  type OrganizationVerificationStatus,
} from '@patudos/shared';

/**
 * Verification state machine of an organization (spec §2). Pure: the service applies the
 * result (timestamps, reviewer) and guards the write against concurrent changes.
 */

/** Fields whose change sends a VERIFIED organization back to review (decision O4). */
export const REVIEW_FIELDS = ['name', 'kind', 'nif'] as const;
export type ReviewField = (typeof REVIEW_FIELDS)[number];

export interface OwnerEditTransition {
  status: OrganizationVerificationStatus;
  /**
   * True when the edit is a (re)submission: `submittedAt = now`, the rejection reason and
   * `verifiedAt`/`verifiedById` are cleared.
   */
  resubmit: boolean;
}

/** New state after the organization edits itself (`PATCH /me/organization`). */
export function nextVerificationState(
  current: OrganizationVerificationStatus,
  changedFields: readonly string[],
): OwnerEditTransition {
  switch (current) {
    case 'PENDING':
      return { status: 'PENDING', resubmit: false };
    case 'REJECTED':
      // Resubmitting is editing (decision 68): any PATCH sends it back to review.
      return { status: 'PENDING', resubmit: true };
    case 'VERIFIED':
      return changedFields.some((f) =>
        (REVIEW_FIELDS as readonly string[]).includes(f),
      )
        ? { status: 'PENDING', resubmit: true }
        : { status: 'VERIFIED', resubmit: false };
  }
}

/**
 * Review fields whose patched value differs from the stored one. The DTO already trims, so
 * "sending the same name" compares equal; `undefined` means "not sent".
 */
export function changedReviewFields(
  current: { name: string; kind: OrganizationKind; nif: string | null },
  patch: { name?: string; kind?: OrganizationKind; nif?: string | null },
): ReviewField[] {
  return REVIEW_FIELDS.filter(
    (field) => patch[field] !== undefined && patch[field] !== current[field],
  );
}

/** New state after an admin action, or null when the action does not apply (409). */
export function reviewTransition(
  current: OrganizationVerificationStatus,
  action: AdminOrganizationAction,
): OrganizationVerificationStatus | null {
  if (action === 'APPROVE') return current === 'PENDING' ? 'VERIFIED' : null;
  // REJECT: a PENDING request, or revoking a VERIFIED organization (decision 73).
  return current === 'REJECTED' ? null : 'REJECTED';
}
