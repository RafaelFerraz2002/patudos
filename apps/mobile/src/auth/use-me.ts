import { useQuery } from '@tanstack/react-query';
import { meApi } from '@/api/auth';
import { useSession } from './session-store';

export const meQueryKey = ['me'] as const;

/** Current user's private profile; only runs while signed in and keeps the session store in sync. */
export function useMe() {
  const status = useSession((s) => s.status);
  const setUser = useSession((s) => s.setUser);
  return useQuery({
    queryKey: meQueryKey,
    queryFn: async () => {
      const user = await meApi.get();
      setUser(user);
      return user;
    },
    enabled: status === 'signedIn',
    staleTime: 60_000,
  });
}
