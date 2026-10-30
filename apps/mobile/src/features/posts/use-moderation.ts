import { type CreateReportBody } from '@patudos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { moderationApi } from '@/api/moderation';
import { feedKeys, postKeys } from '@/features/feed/keys';
import { removeAuthorFromPages } from '@/features/feed/like-cache';
import { type PostFeedData } from '@/features/feed/queries';
import { placesKeys } from '@/features/places/queries';

export function useReport() {
  return useMutation({ mutationFn: (body: CreateReportBody) => moderationApi.report(body) });
}

/** Blocks a user: their posts leave every cached list at once, then the feeds refetch. */
export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => moderationApi.block(userId),
    onSuccess: (_data, userId) => {
      queryClient.setQueriesData<PostFeedData>({ queryKey: feedKeys.all }, (data) =>
        data ? { ...data, pages: removeAuthorFromPages(data.pages, userId) } : data,
      );
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
      void queryClient.invalidateQueries({ queryKey: postKeys.all });
      // The guidance list hides organizations blocked either way.
      void queryClient.invalidateQueries({ queryKey: placesKeys.all });
    },
  });
}
