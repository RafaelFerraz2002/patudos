import { type LatLng, type Post } from '@patudos/shared';
import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { type PostPage, postsApi } from '@/api/posts';
import { useSession } from '@/auth/session-store';
import { animalKeys } from '@/features/animals/queries';
import { roundCoords } from './feed-store';
import { feedKeys, postKeys } from './keys';
import { applyLike, applyLikeToPages, removePostFromPages, updatePostInPages } from './like-cache';

export type PostFeedData = InfiniteData<PostPage>;

const nextCursor = (last: PostPage) => last.nextCursor ?? undefined;

export function useFollowingFeed() {
  const status = useSession((s) => s.status);
  return useInfiniteQuery({
    queryKey: feedKeys.following(),
    queryFn: ({ pageParam }) => postsApi.feedFollowing(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
    enabled: status === 'signedIn',
  });
}

export interface NearbyParams extends LatLng {
  radiusKm: number;
}

/** Pass `null` until the position is known; the query stays idle. */
export function useNearbyFeed(params: NearbyParams | null) {
  const coords = params ? roundCoords(params) : { lat: 0, lng: 0 };
  const radiusKm = params?.radiusKm ?? 0;
  return useInfiniteQuery({
    queryKey: feedKeys.nearby(coords, radiusKm),
    queryFn: ({ pageParam }) =>
      postsApi.feedNearby({ lat: coords.lat, lng: coords.lng, radiusKm, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
    enabled: params !== null,
  });
}

/** Posts of one animal (grid on the animal profile). */
export function useAnimalPosts(animalId: string | undefined) {
  return useInfiniteQuery({
    queryKey: feedKeys.animal(animalId ?? ''),
    queryFn: ({ pageParam }) => postsApi.animalPosts(animalId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
    enabled: !!animalId,
  });
}

/** Flattened items of an infinite post query. */
export function flattenPosts(data: PostFeedData | undefined): Post[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

/** Patches one post in every list cache and in its detail cache. */
export function patchPostEverywhere(
  queryClient: QueryClient,
  postId: string,
  update: (post: Post) => Post,
) {
  queryClient.setQueriesData<PostFeedData>({ queryKey: feedKeys.all }, (data) =>
    data ? { ...data, pages: updatePostInPages(data.pages, postId, update) } : data,
  );
  queryClient.setQueryData<Post>(postKeys.detail(postId), (post) => (post ? update(post) : post));
}

/** Removes one post from every list cache and drops its detail/comments caches. */
export function evictPostEverywhere(queryClient: QueryClient, postId: string) {
  queryClient.setQueriesData<PostFeedData>({ queryKey: feedKeys.all }, (data) =>
    data ? { ...data, pages: removePostFromPages(data.pages, postId) } : data,
  );
  queryClient.removeQueries({ queryKey: postKeys.detail(postId) });
}

type Snapshot = { lists: [readonly unknown[], PostFeedData | undefined][]; detail?: Post };

/**
 * Like / unlike with an optimistic update across every cached page and the detail cache.
 * `mutate(true)` likes, `mutate(false)` unlikes; a failure rolls the snapshot back.
 */
export function useToggleLike(postId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, unknown, boolean, Snapshot>({
    mutationFn: (liked) => (liked ? postsApi.like(postId) : postsApi.unlike(postId)),
    onMutate: async (liked) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: feedKeys.all }),
        queryClient.cancelQueries({ queryKey: postKeys.detail(postId) }),
      ]);
      const snapshot: Snapshot = {
        lists: queryClient.getQueriesData<PostFeedData>({ queryKey: feedKeys.all }),
        detail: queryClient.getQueryData<Post>(postKeys.detail(postId)),
      };
      queryClient.setQueriesData<PostFeedData>({ queryKey: feedKeys.all }, (data) =>
        data ? { ...data, pages: applyLikeToPages(data.pages, postId, liked) } : data,
      );
      queryClient.setQueryData<Post>(postKeys.detail(postId), (post) =>
        post ? applyLike(post, liked) : post,
      );
      return snapshot;
    },
    onError: (_err, _liked, snapshot) => {
      if (!snapshot) return;
      for (const [key, data] of snapshot.lists) queryClient.setQueryData(key, data);
      if (snapshot.detail) queryClient.setQueryData(postKeys.detail(postId), snapshot.detail);
    },
  });
}

export function useDeletePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => postsApi.remove(postId),
    onSuccess: (_data, postId) => {
      evictPostEverywhere(queryClient, postId);
      // postsCount on my animals changed.
      void queryClient.invalidateQueries({ queryKey: animalKeys.mine() });
    },
  });
}
