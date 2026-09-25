import { type UpdateMeBody } from '@patudos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';

/** Drops every cached server response; called whenever the session ends. */
export function useEndSession() {
  const queryClient = useQueryClient();
  return async () => {
    await useSession.getState().signOut();
    queryClient.removeQueries();
  };
}

export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeBody) => meApi.update(body),
    onSuccess: (user) => {
      queryClient.setQueryData(meQueryKey, user);
      useSession.getState().setUser(user);
    },
  });
}

export function useDeleteAccount() {
  const endSession = useEndSession();
  return useMutation({
    mutationFn: async (password: string) => {
      await meApi.delete(password);
      await endSession();
    },
  });
}
