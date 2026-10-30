import {
  type Alert,
  type AlertStatus,
  type CreateAlertBody,
  type CreateSightingBody,
  type LatLng,
  type Sighting,
} from '@patudos/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alertsApi, type MarkFoundBody, type SightingsOrder } from '@/api/alerts';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { animalKeys } from '@/features/animals/queries';
import { roundCoords } from '@/features/feed/feed-store';
import { feedKeys } from '@/features/feed/keys';
import { uuid } from '@/lib/uuid';
import { submitOrQueue, type SubmitOrQueueResult } from '@/offline/submit-or-queue';
import { alertKeys } from './keys';
import { notifiedPollInterval } from './notified-poll';

type AlertPage = Awaited<ReturnType<typeof alertsApi.nearby>>;
const nextCursor = (last: AlertPage) => last.nextCursor ?? undefined;
const NEARBY_PREFIX = ['alerts', 'nearby'] as const;

/** First page of my alerts (an animal has at most one ACTIVE alert, so a page is plenty). */
export function useMyAlerts(status?: AlertStatus) {
  const session = useSession((s) => s.status);
  return useQuery({
    queryKey: alertKeys.mine(status),
    queryFn: () => alertsApi.mine({ status }),
    select: (page) => page.items,
    enabled: session === 'signedIn',
  });
}

export interface NearbyAlertsParams extends LatLng {
  radiusKm: number;
}

/** Pass `null` until the position is known; the query stays idle. */
export function useNearbyAlerts(params: NearbyAlertsParams | null) {
  const coords = params ? roundCoords(params) : { lat: 0, lng: 0 };
  const radiusKm = params?.radiusKm ?? 0;
  return useInfiniteQuery({
    queryKey: alertKeys.nearby(coords, radiusKm),
    queryFn: ({ pageParam }) =>
      alertsApi.nearby({ lat: coords.lat, lng: coords.lng, radiusKm, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
    enabled: params !== null,
  });
}

/**
 * One alert. Right after I create one it is re-read in the background until the "reached N
 * people" count arrives (`notifiedPollInterval`); the screen's pull spinner ignores those reads.
 */
export function useAlert(id: string | undefined) {
  return useQuery({
    queryKey: alertKeys.detail(id ?? ''),
    queryFn: () => alertsApi.get(id as string),
    enabled: !!id,
    refetchInterval: (query) => notifiedPollInterval(query.state.data),
  });
}

/** With `order: 'seenAt'` the API returns the whole trail (oldest first) in one page. */
/** `enabled: false` for someone else's resolved alert (its sightings are not listed to them). */
export function useAlertSightings(
  id: string | undefined,
  order: SightingsOrder = 'seenAt',
  enabled = true,
) {
  return useQuery({
    queryKey: alertKeys.sightings(id ?? '', order),
    queryFn: () => alertsApi.sightings(id as string, { order }),
    select: (page): Sighting[] => page.items,
    enabled: !!id && enabled,
  });
}

function requireUserId(): string {
  const userId = useSession.getState().user?.id;
  if (!userId) {
    throw new ApiClientError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'No user' });
  }
  return userId;
}

/**
 * Creates the alert now or, when offline, queues it in the outbox under the same id (which is
 * also the Idempotency-Key). Only a real creation seeds the detail cache.
 */
export function useCreateAlert() {
  const queryClient = useQueryClient();
  return useMutation<SubmitOrQueueResult<Alert>, unknown, CreateAlertBody>({
    mutationFn: (body) =>
      submitOrQueue({
        id: uuid(),
        kind: 'alert',
        userId: requireUserId(),
        body,
        photoUris: [],
        run: (key) => alertsApi.create(body, key),
      }),
    onSuccess: (outcome, body) => {
      if (outcome.queued) return;
      queryClient.setQueryData<Alert>(alertKeys.detail(outcome.result.id), outcome.result);
      void queryClient.invalidateQueries({ queryKey: alertKeys.mine() });
      void queryClient.invalidateQueries({ queryKey: animalKeys.detail(body.animalId) });
    },
  });
}

export interface AddSightingVariables {
  /** Includes `photoId` when the photo was uploaded before submitting. */
  body: CreateSightingBody;
  /** The picked photo, uploaded by the outbox at flush time when the sighting is queued. */
  localPhotoUri?: string | null;
}

export function useAddSighting(alertId: string) {
  const queryClient = useQueryClient();
  return useMutation<SubmitOrQueueResult<Sighting>, unknown, AddSightingVariables>({
    mutationFn: ({ body, localPhotoUri }) => {
      // The queued copy never carries a photoId: the runner uploads `photoUris` and fills it in.
      const { photoId: _photoId, ...queuedBody } = body;
      return submitOrQueue({
        id: uuid(),
        kind: 'sighting',
        userId: requireUserId(),
        body: { ...queuedBody, alertId },
        photoUris: localPhotoUri ? [localPhotoUri] : [],
        run: (key) => alertsApi.addSighting(alertId, body, key),
      });
    },
    onSuccess: (outcome) => {
      if (outcome.queued) return;
      void queryClient.invalidateQueries({ queryKey: alertKeys.sightings(alertId, 'createdAt') });
      void queryClient.invalidateQueries({ queryKey: alertKeys.sightings(alertId, 'seenAt') });
      void queryClient.invalidateQueries({ queryKey: alertKeys.detail(alertId), exact: true });
    },
  });
}

/** Refreshes every list an alert status change affects (mine, nearby, animal profile). */
function useAfterStatusChange() {
  const queryClient = useQueryClient();
  return (alert: Alert) => {
    queryClient.setQueryData<Alert>(alertKeys.detail(alert.id), alert);
    void queryClient.invalidateQueries({ queryKey: alertKeys.mine() });
    void queryClient.invalidateQueries({ queryKey: NEARBY_PREFIX });
    void queryClient.invalidateQueries({ queryKey: animalKeys.detail(alert.animal.id) });
  };
}

/** "Já o encontrei": closes the alert and optionally publishes a reunion post. */
export function useMarkFound(alertId: string) {
  const queryClient = useQueryClient();
  const refresh = useAfterStatusChange();
  return useMutation({
    mutationFn: (body: MarkFoundBody) => alertsApi.markFound(alertId, body),
    onSuccess: ({ alert }) => {
      refresh(alert);
      // A reunion post may have been published.
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
    },
  });
}

export function useCancelAlert(alertId: string) {
  const refresh = useAfterStatusChange();
  return useMutation({
    mutationFn: () => alertsApi.cancel(alertId),
    onSuccess: (alert) => refresh(alert),
  });
}
