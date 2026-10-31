import { type AuthTokens, type LogoutBody, type PrivateUser } from '@patudos/shared';
import { create } from 'zustand';
import { apiFetch } from '@/api/client';
import { signOutOfGoogle } from '@/features/auth/google';
import { getRegisteredPushToken, setRegisteredPushToken } from '@/notifications/push-token';
import { tokenStorage } from './token-storage';
import { userStorage } from './user-storage';

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

interface SessionState {
  status: SessionStatus;
  tokens: AuthTokens | null;
  /**
   * Last known profile: read from storage on hydration (so an offline cold start knows who is
   * signed in), refreshed by useMe, set eagerly on login/register.
   */
  user: PrivateUser | null;
  /** Reads stored tokens on app start. */
  hydrate: () => Promise<void>;
  signIn: (session: { user: PrivateUser; tokens: AuthTokens }) => Promise<void>;
  setTokens: (tokens: AuthTokens) => Promise<void>;
  setUser: (user: PrivateUser | null) => void;
  /**
   * Clears local state first, then best-effort revokes the refresh token server-side and
   * removes this device's push token from the account (also on a forced sign-out), and signs out
   * of Google on the phone so the next "Continuar com o Google" shows the account chooser.
   */
  signOut: () => Promise<void>;
}

/** Best-effort: a keychain failure must never break sign-in or sign-out. */
async function persistUser(user: PrivateUser | null): Promise<void> {
  try {
    if (user) await userStorage.set(user);
    else await userStorage.clear();
  } catch {
    // The profile is refetched by useMe; losing the cached copy only affects offline starts.
  }
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'loading',
  tokens: null,
  user: null,

  hydrate: async () => {
    const tokens = await tokenStorage.get();
    if (!tokens) {
      set({ tokens: null, user: null, status: 'signedOut' });
      return;
    }
    const user = await userStorage.get();
    set({ tokens, user, status: 'signedIn' });
  },

  signIn: async ({ user, tokens }) => {
    await Promise.all([tokenStorage.set(tokens), persistUser(user)]);
    set({ user, tokens, status: 'signedIn' });
  },

  setTokens: async (tokens) => {
    await tokenStorage.set(tokens);
    set({ tokens });
  },

  setUser: (user) => {
    // A profile fetch that resolves after sign-out must not write the user back to storage.
    if (!get().tokens) return;
    set({ user });
    void persistUser(user);
  },

  signOut: async () => {
    const { tokens, user } = get();
    const expoPushToken = getRegisteredPushToken();
    setRegisteredPushToken(null);
    await Promise.all([tokenStorage.clear(), persistUser(null)]);
    set({ user: null, tokens: null, status: 'signedOut' });
    if (tokens) {
      // The refresh token identifies the user even when the access token has expired, so
      // the device is removed without needing an authenticated request.
      const body: LogoutBody = {
        refreshToken: tokens.refreshToken,
        ...(expoPushToken ? { expoPushToken } : {}),
      };
      apiFetch('/v1/auth/logout', { method: 'POST', body }).catch(() => {});
    }
    // Best effort, never awaited by the UI path; a no-op without the Google client ID (decision 250).
    // Only for accounts with Google: a password-only sign-out never wakes Play services (268).
    if (user?.authMethods?.includes('GOOGLE')) signOutOfGoogle().catch(() => {});
  },
}));
