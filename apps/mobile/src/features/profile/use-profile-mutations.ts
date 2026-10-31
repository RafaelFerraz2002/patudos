import { type UpdateMeBody } from '@patudos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { revokeGoogleAccess, signInWithGoogle } from '@/features/auth/google';
import { meQueryKey } from '@/auth/use-me';
import { useSentScans } from '@/features/qr/sent-scans-store';
import { clearOutbox } from '@/offline/outbox-actions';

/**
 * Ends the session: drops the queued offline creations (and their local photos) and the
 * remembered collar finds, then signs out (the logout also removes this device's push token
 * from the account). The query cache is cleared by `clearCacheOnSignOut` (installed in
 * `app/_layout.tsx`) on every sign-out, forced ones included; it is cleared here as well, so
 * a manual sign-out never depends on that subscription staying wired in the layout.
 */
export function useEndSession() {
  const queryClient = useQueryClient();
  return async () => {
    clearOutbox();
    useSentScans.getState().clear();
    await useSession.getState().signOut();
    queryClient.clear();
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

/** How the person confirms the deletion: the password, or the linked Google account (decision 243). */
export type DeleteAccountConfirmation = { password: string } | { google: true };

export function useDeleteAccount() {
  const endSession = useEndSession();
  return useMutation({
    /** `'cancelled'` when the Google account chooser was closed: nothing was deleted. */
    mutationFn: async (confirm: DeleteAccountConfirmation): Promise<'deleted' | 'cancelled'> => {
      if ('password' in confirm) {
        await meApi.delete({ password: confirm.password });
      } else {
        const account = await signInWithGoogle();
        if (!account) return 'cancelled';
        await meApi.delete({ googleIdToken: account.idToken });
        // Also takes Patudos off the Google account's authorised apps (decision 250).
        await revokeGoogleAccess();
      }
      await endSession();
      return 'deleted';
    },
  });
}
