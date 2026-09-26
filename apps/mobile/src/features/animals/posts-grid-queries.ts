import { useInfiniteQuery } from '@tanstack/react-query';
import { animalsApi } from '@/api/animals';

/** Sub-resources of an animal; prefixed with `['animals', id]` so deleting the animal drops them. */
export const animalSocialKeys = {
  posts: (id: string) => ['animals', id, 'posts'] as const,
  followers: (id: string) => ['animals', id, 'followers'] as const,
};

/** The animal's posts, newest first, one page per cursor. */
export function useAnimalPosts(animalId: string | undefined) {
  return useInfiniteQuery({
    queryKey: animalSocialKeys.posts(animalId ?? ''),
    queryFn: ({ pageParam }) => animalsApi.posts(animalId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!animalId,
  });
}

export function useAnimalFollowers(animalId: string | undefined) {
  return useInfiniteQuery({
    queryKey: animalSocialKeys.followers(animalId ?? ''),
    queryFn: ({ pageParam }) => animalsApi.followers(animalId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!animalId,
  });
}
