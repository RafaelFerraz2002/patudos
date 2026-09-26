import { type LatLng } from '@patudos/shared';

/** Every post list (feeds and animal grids) lives under `['feed']` so cache patches reach all. */
export const feedKeys = {
  all: ['feed'] as const,
  following: () => ['feed', 'following'] as const,
  nearby: (coords: LatLng, radiusKm: number) =>
    ['feed', 'nearby', coords.lat, coords.lng, radiusKm] as const,
  animal: (animalId: string) => ['feed', 'animal', animalId] as const,
};

export const postKeys = {
  all: ['posts'] as const,
  detail: (id: string) => ['posts', id] as const,
  comments: (id: string) => ['posts', id, 'comments'] as const,
};
