import { type CreateReportBody, MODERATION_ERROR_CODES } from '@patudos/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/api/client';
import { moderationApi } from '@/api/moderation';
import { useSession } from '@/auth/session-store';
import { placesKeys } from '@/features/places/queries';
import { animalKeys } from './queries';

export const blockedUsersKey = ['me', 'blocks'] as const;

/** i18n key for a failed report. */
export function reportErrorKey(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'UNAUTHORIZED') return 'moderation.report.errors.UNAUTHORIZED';
    if (
      err.code === MODERATION_ERROR_CODES.ALREADY_REPORTED ||
      err.code === MODERATION_ERROR_CODES.CANNOT_REPORT_SELF
    ) {
      return `moderation.report.errors.${err.code}`;
    }
  }
  return 'moderation.report.errors.generic';
}

/** i18n key for a failed block. */
export function blockErrorKey(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'UNAUTHORIZED') return 'moderation.block.errors.UNAUTHORIZED';
    if (err.code === MODERATION_ERROR_CODES.CANNOT_BLOCK_SELF) {
      return `moderation.block.errors.${err.code}`;
    }
  }
  return 'moderation.block.errors.generic';
}

export function useReport() {
  return useMutation({ mutationFn: (body: CreateReportBody) => moderationApi.report(body) });
}

/** Blocks a user; every animal/feed cache is invalidated because blocks filter what is shown. */
export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => moderationApi.block(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: blockedUsersKey });
      void queryClient.invalidateQueries({ queryKey: animalKeys.all });
      // The guidance list hides organizations blocked either way.
      void queryClient.invalidateQueries({ queryKey: placesKeys.all });
    },
  });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => moderationApi.unblock(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: blockedUsersKey });
      void queryClient.invalidateQueries({ queryKey: animalKeys.all });
      // The guidance list hides organizations blocked either way.
      void queryClient.invalidateQueries({ queryKey: placesKeys.all });
    },
  });
}

export function useBlockedUsers() {
  const status = useSession((s) => s.status);
  return useInfiniteQuery({
    queryKey: blockedUsersKey,
    queryFn: ({ pageParam }) => moderationApi.listBlocked(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: status === 'signedIn',
  });
}
