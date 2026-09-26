import { type Prisma } from '../generated/prisma/client.js';

/**
 * The single definition of "can this viewer see this found report":
 *  - the reporter always sees their own reports, whatever the status;
 *  - everyone else (and anonymous viewers) sees only OPEN reports whose reporter is not
 *    hidden for them (blocked either way).
 * The nearby list mirrors this in SQL (found.geo.repository.ts), OPEN only.
 */
export function foundVisibleWhere(
  viewerId: string | null,
  hiddenUserIds: string[],
): Prisma.FoundReportWhereInput {
  if (!viewerId) return { status: 'OPEN' };
  return {
    OR: [
      { reporterId: viewerId },
      { status: 'OPEN', reporterId: { notIn: hiddenUserIds } },
    ],
  };
}

/**
 * Matches that entitle `viewerId` to the exact found point (PLAN §2): a live
 * (non-dismissed) match between the report and an alert the viewer owns.
 */
export function exactLocationMatchWhere(
  viewerId: string,
  foundReportIds: string[],
): Prisma.MatchWhereInput {
  return {
    foundReportId: { in: foundReportIds },
    dismissedAt: null,
    alert: { ownerId: viewerId },
  };
}

/**
 * Whether the viewer gets the exact point of a report: they reported it, or it is in
 * `matchedIds` (reports with a live match to one of the viewer's alerts).
 */
export function seesExactLocation(
  viewerId: string | null,
  report: { id: string; reporterId: string },
  matchedIds: ReadonlySet<string>,
): boolean {
  if (!viewerId) return false;
  return report.reporterId === viewerId || matchedIds.has(report.id);
}
