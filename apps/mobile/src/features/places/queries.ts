import { type LatLng, PLACES_POINT_DECIMALS, roundPlacePoint } from '@patudos/shared';
import { useQuery } from '@tanstack/react-query';
import { placesApi } from '@/api/places';

export const placesKeys = {
  all: ['places'] as const,
  nearby: (point: LatLng) =>
    [
      'places',
      'nearby',
      point.lat.toFixed(PLACES_POINT_DECIMALS),
      point.lng.toFixed(PLACES_POINT_DECIMALS),
    ] as const,
};

/**
 * The found-animal guidance list around a point the app already has (never a new location
 * request), cut to ~110 m by the shared `roundPlacePoint` (the same cut as the web, PLAN §8
 * 138). The request carries the rounded point, so one key is one request. The card passes
 * `enabled = false` while offline (`useIsOnline`): the query then waits instead of failing
 * and runs when the network comes back.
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
