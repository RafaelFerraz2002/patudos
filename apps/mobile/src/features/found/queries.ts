import {
  type CreateFoundReportBody,
  type FoundReport,
  type FoundReportStatus,
  type LatLng,
  type UpdateFoundReportBody,
} from '@patudos/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiClientError } from '@/api/client';
import { foundApi } from '@/api/found';
import { useSession } from '@/auth/session-store';
import { roundCoords } from '@/features/feed/feed-store';
import { uuid } from '@/lib/uuid';
import { submitOrQueue, type SubmitOrQueueResult } from '@/offline/submit-or-queue';
import { foundKeys } from './keys';

type FoundPage = Awaited<ReturnType<typeof foundApi.nearby>>;
type MatchPage = Awaited<ReturnType<typeof foundApi.matches>>;
export type CreateFoundResult = Awaited<ReturnType<typeof foundApi.create>>;
const NEARBY_PREFIX = ['found', 'nearby'] as const;

/** First page of my found reports (OPEN by default: the ones still waiting for an owner). */
export function useMyFoundReports(status: FoundReportStatus = 'OPEN') {
  const session = useSession((s) => s.status);
  return useQuery({
    queryKey: foundKeys.mine(status),
    queryFn: () => foundApi.mine({ status }),
    select: (page) => page.items,
    enabled: session === 'signedIn',
  });
}

export interface NearbyFoundParams extends LatLng {
  radiusKm: number;
}

/** Pass `null` until the position is known (or while another list is showing); stays idle. */
export function useNearbyFoundReports(params: NearbyFoundParams | null) {
  const coords = params ? roundCoords(params) : { lat: 0, lng: 0 };
  const radiusKm = params?.radiusKm ?? 0;
  return useInfiniteQuery({
    queryKey: foundKeys.nearby(coords, radiusKm),
    queryFn: ({ pageParam }) =>
      foundApi.nearby({ lat: coords.lat, lng: coords.lng, radiusKm, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: FoundPage) => last.nextCursor ?? undefined,
    enabled: params !== null,
  });
}

export function useFoundReport(id: string | undefined) {
  return useQuery({
    queryKey: foundKeys.detail(id ?? ''),
    queryFn: () => foundApi.get(id as string),
    enabled: !!id,
  });
}

/** Reporter only: non-dismissed matches, each with its alert embedded. */
export function useFoundMatches(id: string | undefined, enabled = true) {
  return useInfiniteQuery({
    queryKey: foundKeys.matches(id ?? ''),
    queryFn: ({ pageParam }) => foundApi.matches(id as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: MatchPage) => last.nextCursor ?? undefined,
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

export interface CreateFoundVariables {
  /** Includes the ids of the photos already uploaded. */
  body: CreateFoundReportBody;
  /** The picked photos, uploaded by the outbox at flush time when the report is queued. */
  localPhotoUris: string[];
}

/**
 * Registers the found animal now or, when offline, queues it in the outbox under the same id
 * (also the Idempotency-Key). A real creation seeds the detail cache and the report's matches,
 * so the detail screen shows the immediate matches without another request.
 */
export function useCreateFoundReport() {
  const queryClient = useQueryClient();
  return useMutation<SubmitOrQueueResult<CreateFoundResult>, unknown, CreateFoundVariables>({
    mutationFn: ({ body, localPhotoUris }) =>
      submitOrQueue({
        id: uuid(),
        kind: 'found',
        userId: requireUserId(),
        // The runner uploads `photoUris` at flush time and fills `photoIds` in.
        body: { ...body, photoIds: [] },
        photoUris: localPhotoUris,
        run: (key) => foundApi.create(body, key),
      }),
    onSuccess: (outcome) => {
      if (outcome.queued) return;
      const { report, matches } = outcome.result;
      queryClient.setQueryData<FoundReport>(foundKeys.detail(report.id), report);
      queryClient.setQueryData<InfiniteData<MatchPage, string | undefined>>(
        foundKeys.matches(report.id),
        { pages: [{ items: matches, nextCursor: null }], pageParams: [undefined] },
      );
      void queryClient.invalidateQueries({ queryKey: foundKeys.mine() });
      void queryClient.invalidateQueries({ queryKey: NEARBY_PREFIX });
    },
  });
}

/** "Voltou para o dono" / "Fechar registo" (reporter only). */
export function useUpdateFoundReport(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateFoundReportBody) => foundApi.update(id, body),
    onSuccess: (report) => {
      queryClient.setQueryData<FoundReport>(foundKeys.detail(id), report);
      void queryClient.invalidateQueries({ queryKey: foundKeys.mine() });
      void queryClient.invalidateQueries({ queryKey: NEARBY_PREFIX });
    },
  });
}
