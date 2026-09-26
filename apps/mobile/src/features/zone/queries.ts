import { type PutAlertZoneBody } from '@patudos/shared';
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

/** Saves the zone; the response (with the stored, shifted point) replaces the cache. */
export function usePutZone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PutAlertZoneBody) => notificationsApi.putZone(body),
    onSuccess: (response) => queryClient.setQueryData<ZoneResponse>(zoneKeys.zone(), response),
  });
}
