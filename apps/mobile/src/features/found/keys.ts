import { type LatLng } from '@patudos/shared';

export const foundKeys = {
  all: ['found'] as const,
  mine: () => ['found', 'mine'] as const,
  nearby: (coords: LatLng, radiusKm: number) =>
    ['found', 'nearby', coords.lat, coords.lng, radiusKm] as const,
  detail: (id: string) => ['found', 'detail', id] as const,
  matches: (id: string) => ['found', 'detail', id, 'matches'] as const,
};
