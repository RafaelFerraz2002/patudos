import { type LatLng, type PutAlertZoneBody } from '@patudos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '@/api/notifications';
import { useSession } from '@/auth/session-store';

export const zoneKeys = { zone: () => ['zone'] as const };

export type ZoneResponse = Awaited<ReturnType<typeof notificationsApi.getZone>>;

/** My alert zone (`{ zone: null }` until I set one). */
export function useZone() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: zoneKeys.zone(),
    queryFn: () => notificationsApi.getZone(),
    enabled: signedIn,
  });
}

/**
 * The PUT body. The API stores the point shifted ~200 m, so re-sending the point it returned
 * would shift it again: the location goes only when the user placed the marker in this
 * session (`moved`) or for the first save; otherwise the stored point is kept.
 */
export function zoneSaveBody(input: {
  hasZone: boolean;
  moved: LatLng | null;
  shown: LatLng;
  radiusM: number;
  enabled: boolean;
}): PutAlertZoneBody {
  const { hasZone, moved, shown, radiusM, enabled } = input;
  const location = moved ?? (hasZone ? undefined : shown);
  return location ? { location, radiusM, enabled } : { radiusM, enabled };
}

/** Saves the zone; the response (with the stored, shifted point) replaces the cache. */
export function usePutZone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PutAlertZoneBody) => notificationsApi.putZone(body),
    onSuccess: (response) => queryClient.setQueryData<ZoneResponse>(zoneKeys.zone(), response),
  });
}
