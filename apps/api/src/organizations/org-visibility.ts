import {
  type OrganizationVerificationStatus,
  type OrgRef,
} from '@patudos/shared';
import { Prisma } from '../generated/prisma/client.js';

/**
 * The single definition of "this organization is public" (decision 67): VERIFIED and its
 * user ACTIVE. Only a public organization has a page, a badge, a map pin and a place in
 * `nearby`; until then (and once suspended) the account behaves exactly like a personal one.
 * Every other file uses one of the three forms below — none decides it on its own.
 */
export const publicOrgWhere = {
  verificationStatus: 'VERIFIED',
  user: { status: 'ACTIVE' },
} satisfies Prisma.OrganizationWhereInput;

/**
 * SQL form of `publicOrgWhere` for an `"Organization"` row aliased `alias` (a constant in
 * the calling query, never input).
 */
export function publicOrgSql(alias: 'o'): Prisma.Sql {
  const o = Prisma.raw(alias);
  return Prisma.sql`${o}."verificationStatus" = 'VERIFIED'
    AND EXISTS (SELECT 1 FROM "User" ou WHERE ou.id = ${o}."userId" AND ou.status = 'ACTIVE')`;
}

/** In-memory form of `publicOrgWhere`, for rows already loaded with their user's status. */
export function isPublicOrg(
  org: { verificationStatus: OrganizationVerificationStatus } | null,
  userStatus: 'ACTIVE' | 'SUSPENDED',
): boolean {
  return org?.verificationStatus === 'VERIFIED' && userStatus === 'ACTIVE';
}

/** The badge reference of a public organization, or null (see `isPublicOrg`). */
export function toOrgRef(
  org: {
    publicSlug: string;
    kind: OrgRef['kind'];
    name: string;
    verificationStatus: OrganizationVerificationStatus;
  } | null,
  userStatus: 'ACTIVE' | 'SUSPENDED',
): OrgRef | null {
  if (!org || !isPublicOrg(org, userStatus)) return null;
  return { publicSlug: org.publicSlug, kind: org.kind, name: org.name };
}

/**
 * Public organizations a signed-in viewer may see: blocked either way → hidden in the app
 * (decision 74). Anonymous callers pass an empty list.
 */
export function orgVisibleWhere(
  hiddenUserIds: string[],
): Prisma.OrganizationWhereInput {
  return hiddenUserIds.length
    ? { ...publicOrgWhere, userId: { notIn: hiddenUserIds } }
    : publicOrgWhere;
}
