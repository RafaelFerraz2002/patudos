import { type Match } from '@patudos/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { alertsApi } from '@/api/alerts';
import { matchesApi } from '@/api/matches';
import { alertKeys } from '@/features/alerts/keys';
import { foundKeys } from '@/features/found/keys';

type MatchPage = Awaited<ReturnType<typeof alertsApi.matches>>;
export type MatchPages = InfiniteData<MatchPage>;

/** Non-dismissed matches of one of my alerts (owner only), best first as the API sorts them. */
export function useAlertMatches(alertId: string | undefined) {
  return useInfiniteQuery({
    queryKey: alertKeys.matches(alertId ?? ''),
    queryFn: ({ pageParam }) => alertsApi.matches(alertId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: MatchPage) => last.nextCursor ?? undefined,
    enabled: !!alertId,
  });
}

export function flattenMatches(data: MatchPages | undefined): Match[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

/** "Não é este": hides the match and refreshes the list and the alert's match count. */
export function useDismissMatch(alertId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) => matchesApi.dismiss(matchId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: alertKeys.matches(alertId) });
      void queryClient.invalidateQueries({ queryKey: alertKeys.detail(alertId), exact: true });
    },
  });
}

/** "Não é este" from the reporter's side: refreshes the report's matches and its count. */
export function useDismissFoundMatch(foundReportId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) => matchesApi.dismiss(matchId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: foundKeys.matches(foundReportId) });
      void queryClient.invalidateQueries({
        queryKey: foundKeys.detail(foundReportId),
        exact: true,
      });
    },
  });
}
