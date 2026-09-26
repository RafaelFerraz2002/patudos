import { type Prisma } from '../generated/prisma/client.js';

/**
 * The single definition of "can this viewer see this alert":
 *  - the owner always sees their own alerts, whatever the status;
 *  - everyone else (and anonymous viewers) sees only ACTIVE alerts whose owner is not
 *    hidden for them (blocked either way).
 * The nearby list mirrors this in SQL (alerts.geo.repository.ts), ACTIVE only.
 */
export function alertVisibleWhere(
  viewerId: string | null,
  hiddenUserIds: string[],
): Prisma.LostAlertWhereInput {
  if (!viewerId) return { status: 'ACTIVE' };
  return {
    OR: [
      { ownerId: viewerId },
      { status: 'ACTIVE', ownerId: { notIn: hiddenUserIds } },
    ],
  };
}
