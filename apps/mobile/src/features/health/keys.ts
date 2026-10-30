import { type HealthEntryType } from '@patudos/shared';

/**
 * Everything of the health booklet lives under `['health']`: any create, edit or delete
 * invalidates it whole, because the pending flag of the other entries of a series changes too.
 */
export const healthKeys = {
  all: ['health'] as const,
  /** History of one animal, per type filter (`[]` = everything). */
  list: (animalId: string, types: readonly HealthEntryType[]) =>
    ['health', animalId, 'list', types] as const,
  listsOf: (animalId: string) => ['health', animalId, 'list'] as const,
  entry: (animalId: string, entryId: string) => ['health', animalId, 'entry', entryId] as const,
  /** The latest weight and the one before. */
  weights: (animalId: string) => ['health', animalId, 'weights'] as const,
  /** Pending entries of all my animals, or of one. */
  upcoming: (animalId?: string) => ['health', 'upcoming', animalId ?? 'all'] as const,
  upcomingAll: () => ['health', 'upcoming'] as const,
};
