import { type Prisma } from '../generated/prisma/client.js';

/**
 * The alert detail (`GET /alerts/:id`): like `alertVisibleWhere`, but a
 * FOUND alert stays readable for everyone (the happy ending for those who helped, as on the
 * web page), without the exact point or the reward (alert.mapper.ts). CANCELLED stays hidden;
 * lists, the map, sightings, chats and every write keep `alertVisibleWhere` (ACTIVE only).
 */
export function alertDetailVisibleWhere(
  viewerId: string | null,
  hiddenUserIds: string[],
): Prisma.LostAlertWhereInput {
  const others: Prisma.LostAlertWhereInput = {
    status: { in: ['ACTIVE', 'FOUND'] },
    ...(hiddenUserIds.length ? { ownerId: { notIn: hiddenUserIds } } : {}),
  };
  if (!viewerId) return others;
  return { OR: [{ ownerId: viewerId }, others] };
}

/**
 * The single definition of "can this viewer see this alert":
 *  - the owner always sees their own alerts, whatever the status;
 *  - everyone else (and anonymous viewers) sees only ACTIVE alerts whose owner is not
 *    hidden for them (blocked either way).
 * The nearby list mirrors this in SQL (alerts.geo.repository.ts), ACTIVE only, and
 * `activeAlertVisibleTo` in memory for the animal profile's `activeAlert`.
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

/**
 * `alertVisibleWhere` for an ACTIVE alert already loaded with its animal (the profile's
 * `PublicAnimalDto.activeAlert`): its owner and anonymous viewers see it, and so does anyone
 * not blocked either way with the owner (`hiddenUserIds` of the viewer).
 */
export function activeAlertVisibleTo(
  ownerId: string,
  viewerId: string | null,
  hiddenUserIds: readonly string[],
): boolean {
  return !viewerId || viewerId === ownerId || !hiddenUserIds.includes(ownerId);
}
