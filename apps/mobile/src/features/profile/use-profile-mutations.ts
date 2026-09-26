import { type UpdateMeBody } from '@patudos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';
import { unregisterForPush } from '@/notifications/push';
import { clearOutbox } from '@/offline/outbox-actions';

/**
 * Ends the session: unregisters this device from push (best-effort, while the token still
 * works), drops the queued offline creations (and their local photos) and every cached server response.
 */
export function useEndSession() {
  const queryClient = useQueryClient();
  return async () => {
    // Not awaited (offline it would stall sign-out); the request is built with the current
    // access token synchronously, before signOut clears it.
    void unregisterForPush();
    clearOutbox();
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
