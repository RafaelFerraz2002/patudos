import { type Prisma, type PrismaClient } from '../generated/prisma/client.js';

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
 * Ids (among `foundReportIds`) whose exact point `viewerId` may see without being the
 * reporter (PLAN §2: "exato só para o dono de um alerta com correspondência, dentro do
 * chat"). All of these must hold:
 *  - a non-dismissed match links the report to an alert the viewer owns;
 *  - that alert is ACTIVE (cancelling or resolving it takes the point away again);
 *  - the viewer and the reporter share a conversation about that report or that alert,
 *    in which the reporter has sent at least one message (the finder chose to talk).
 * A fake alert created to trigger a match therefore reveals nothing on its own.
 */
export async function exactLocationReportIds(
  prisma: PrismaClient,
  viewerId: string,
  foundReportIds: string[],
): Promise<Set<string>> {
  if (foundReportIds.length === 0) return new Set();
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT f.id::text AS id
    FROM "Match" m
    JOIN "LostAlert" a ON a.id = m."alertId"
    JOIN "FoundReport" f ON f.id = m."foundReportId"
    WHERE f.id::text = ANY(${foundReportIds}::text[])
      AND m."dismissedAt" IS NULL
      AND a."ownerId" = ${viewerId}::uuid
      AND a.status = 'ACTIVE'
      AND EXISTS (
        SELECT 1
        FROM "Conversation" c
        JOIN "Message" msg ON msg."conversationId" = c.id AND msg."senderId" = f."reporterId"
        WHERE ((c."contextType" = 'FOUND_REPORT' AND c."contextId" = f.id)
            OR (c."contextType" = 'ALERT' AND c."contextId" = a.id))
          AND ((c."ownerId" = a."ownerId" AND c."otherUserId" = f."reporterId")
            OR (c."ownerId" = f."reporterId" AND c."otherUserId" = a."ownerId"))
      )`;
  return new Set(rows.map((r) => r.id));
}

/**
 * Whether the viewer gets the exact point of a report: they reported it, or it is in
 * `entitledIds` (from exactLocationReportIds).
 */
export function seesExactLocation(
  viewerId: string | null,
  report: { id: string; reporterId: string },
  entitledIds: ReadonlySet<string>,
): boolean {
  if (!viewerId) return false;
  return report.reporterId === viewerId || entitledIds.has(report.id);
}
