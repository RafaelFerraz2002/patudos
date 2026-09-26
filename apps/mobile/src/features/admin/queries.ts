import { type CursorPage, type Report, type ResolveReportBody } from '@patudos/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { adminApi, type ReportStatus } from '@/api/admin';

export const adminKeys = {
  all: ['admin'] as const,
  reports: (status: ReportStatus) => ['admin', 'reports', status] as const,
};

type ReportPages = InfiniteData<CursorPage<Report>, string | undefined>;

export function useAdminReports(status: ReportStatus, enabled = true) {
  return useInfiniteQuery({
    queryKey: adminKeys.reports(status),
    queryFn: ({ pageParam }) => adminApi.reports({ status, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** Removes one report from every cached page of a status list. */
export function withoutReport(data: ReportPages | undefined, id: string): ReportPages | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.filter((r) => r.id !== id),
    })),
  };
}

export interface ResolveVariables {
  id: string;
  body: ResolveReportBody;
}

/**
 * Resolves a report. On success the item leaves the OPEN list immediately and the other lists are
 * refetched so it shows up under its new status.
 */
export function useResolveReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: ResolveVariables) => adminApi.resolve(id, body),
    onSuccess: (resolved) => {
      queryClient.setQueryData<ReportPages>(adminKeys.reports('OPEN'), (data) =>
        withoutReport(data, resolved.id),
      );
      void queryClient.invalidateQueries({ queryKey: adminKeys.reports('ACTIONED') });
      void queryClient.invalidateQueries({ queryKey: adminKeys.reports('DISMISSED') });
    },
    onError: (_err, { id }) => {
      // 409/404: someone else got there first — drop the stale row and refresh.
      queryClient.setQueryData<ReportPages>(adminKeys.reports('OPEN'), (data) =>
        withoutReport(data, id),
      );
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}
