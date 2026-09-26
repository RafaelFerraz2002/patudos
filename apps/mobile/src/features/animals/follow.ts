import { SOCIAL_ERROR_CODES } from '@patudos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type Animal, animalsApi } from '@/api/animals';
import { ApiClientError } from '@/api/client';
import { animalSocialKeys } from './posts-grid-queries';
import { animalKeys } from './queries';

/** The animal as the cache sees it after (un)following. Counts never go negative. */
export function applyFollow<T extends Pick<Animal, 'followedByMe' | 'followersCount'>>(
  animal: T,
  follow: boolean,
): T {
  if (animal.followedByMe === follow) return animal;
  const delta = follow ? 1 : -1;
  return {
    ...animal,
    followedByMe: follow,
    followersCount: Math.max(0, animal.followersCount + delta),
  };
}

export type FollowErrorKind = 'signIn' | 'message';

/**
 * How the UI should react to a failed follow toggle: prompt to sign in for a missing/expired
 * session, otherwise show the translated message for the code (falls back to a generic one).
 */
export function describeFollowError(err: unknown): { kind: FollowErrorKind; key: string } {
  if (err instanceof ApiClientError) {
    if (err.code === 'UNAUTHORIZED' || err.statusCode === 401) {
      return { kind: 'signIn', key: 'animals.follow.signInTitle' };
    }
    if (
      err.code === SOCIAL_ERROR_CODES.USER_BLOCKED ||
      err.code === SOCIAL_ERROR_CODES.CANNOT_FOLLOW_OWN_ANIMAL
    ) {
      return { kind: 'message', key: `animals.follow.errors.${err.code}` };
    }
  }
  return { kind: 'message', key: 'animals.follow.errors.generic' };
}

interface Context {
  previous: Animal | undefined;
}

/**
 * Follow/unfollow with an optimistic update of the detail cache and rollback on error.
 * `mutate(true)` follows, `mutate(false)` unfollows.
 */
export function useToggleFollow(animalId: string) {
  const queryClient = useQueryClient();
  const key = animalKeys.detail(animalId);
  return useMutation<void, unknown, boolean, Context>({
    mutationFn: (follow) => (follow ? animalsApi.follow(animalId) : animalsApi.unfollow(animalId)),
    onMutate: async (follow) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Animal>(key);
      if (previous) queryClient.setQueryData<Animal>(key, applyFollow(previous, follow));
      return { previous };
    },
    onError: (_err, _follow, context) => {
      if (context?.previous) queryClient.setQueryData<Animal>(key, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: animalSocialKeys.followers(animalId) });
    },
  });
}
