import { type LatLng } from '@patudos/shared';
import { useQuery } from '@tanstack/react-query';
import { placesApi } from '@/api/places';

/** ~110 m: enough for "the nearest vet", and the same cut the web applies (PLAN §8, 125). */
const round3 = (n: number) => Math.round(n * 1e3) / 1e3;

export function roundPlacePoint(point: LatLng): LatLng {
  return { lat: round3(point.lat), lng: round3(point.lng) };
}

export const placesKeys = {
  all: ['places'] as const,
  nearby: (point: LatLng) =>
    ['places', 'nearby', point.lat.toFixed(3), point.lng.toFixed(3)] as const,
};

/**
 * The found-animal guidance list around a point the app already has (never a new location
 * request). The request carries the rounded point, so one key is one request. Default
 * `networkMode` (`online`): without network the query waits paused (`isPaused`) and runs
 * when the network comes back.
 */
export function useNearbyPlaces(point: LatLng, enabled = true) {
  const rounded = roundPlacePoint(point);
  return useQuery({
    queryKey: placesKeys.nearby(rounded),
    queryFn: () => placesApi.guidance(rounded),
    staleTime: 10 * 60_000,
    enabled,
  });
}
