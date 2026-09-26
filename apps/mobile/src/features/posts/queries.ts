import { type Comment, type CreatePostBody, type Post } from '@patudos/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { type CommentPage, postsApi } from '@/api/posts';
import { animalKeys } from '@/features/animals/queries';
import { feedKeys, postKeys } from '@/features/feed/keys';
import { applyCommentDelta, findPostInPages } from '@/features/feed/like-cache';
import { type PostFeedData, patchPostEverywhere } from '@/features/feed/queries';

export type CommentsData = InfiniteData<CommentPage>;

/** One post; seeded from whichever feed page already holds it so the detail opens instantly. */
export function usePost(id: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: postKeys.detail(id ?? ''),
    queryFn: () => postsApi.get(id as string),
    enabled: !!id,
    placeholderData: () => {
      if (!id) return undefined;
      for (const [, data] of queryClient.getQueriesData<PostFeedData>({ queryKey: feedKeys.all })) {
        const found = findPostInPages(data?.pages, id);
        if (found) return found;
      }
      return undefined;
    },
  });
}

/** Newest first, cursor paginated. */
export function useComments(postId: string | undefined) {
  return useInfiniteQuery({
    queryKey: postKeys.comments(postId ?? ''),
    queryFn: ({ pageParam }) => postsApi.comments(postId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!postId,
  });
}

export function flattenComments(data: CommentsData | undefined): Comment[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

export function useAddComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => postsApi.addComment(postId, body),
    onSuccess: (comment) => {
      // Newest first: prepend to the first page (or create it when the list was empty).
      queryClient.setQueryData<CommentsData>(postKeys.comments(postId), (data) => {
        if (!data || data.pages.length === 0) {
          return { pages: [{ items: [comment], nextCursor: null }], pageParams: [undefined] };
        }
        const [first, ...rest] = data.pages;
        return {
          ...data,
          pages: [
            { ...(first as CommentPage), items: [comment, ...(first as CommentPage).items] },
            ...rest,
          ],
        };
      });
      patchPostEverywhere(queryClient, postId, (post) => applyCommentDelta(post, 1));
    },
  });
}

export function useDeleteComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => postsApi.deleteComment(commentId),
    onSuccess: (_data, commentId) => {
      queryClient.setQueryData<CommentsData>(postKeys.comments(postId), (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((c) => c.id !== commentId),
              })),
            }
          : data,
      );
      patchPostEverywhere(queryClient, postId, (post) => applyCommentDelta(post, -1));
    },
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePostBody) => postsApi.create(body),
    onSuccess: (post: Post) => {
      queryClient.setQueryData<Post>(postKeys.detail(post.id), post);
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
      // postsCount on my animals changed.
      void queryClient.invalidateQueries({ queryKey: animalKeys.mine() });
    },
  });
}
