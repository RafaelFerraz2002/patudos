import { type AuthTokens, type PrivateUser } from '@patudos/shared';
import { create } from 'zustand';
import { apiFetch } from '@/api/client';
import { tokenStorage } from './token-storage';

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

interface SessionState {
  status: SessionStatus;
  tokens: AuthTokens | null;
  /** Loaded lazily (useMe) after hydration; set eagerly on login/register. */
  user: PrivateUser | null;
  /** Reads stored tokens on app start. */
  hydrate: () => Promise<void>;
  signIn: (session: { user: PrivateUser; tokens: AuthTokens }) => Promise<void>;
  setTokens: (tokens: AuthTokens) => Promise<void>;
  setUser: (user: PrivateUser | null) => void;
  /** Clears local state first, then best-effort revokes the refresh token server-side. */
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'loading',
  tokens: null,
  user: null,

  hydrate: async () => {
    const tokens = await tokenStorage.get();
    set(
      tokens ? { tokens, status: 'signedIn' } : { tokens: null, user: null, status: 'signedOut' },
    );
  },

  signIn: async ({ user, tokens }) => {
    await tokenStorage.set(tokens);
    set({ user, tokens, status: 'signedIn' });
  },

  setTokens: async (tokens) => {
    await tokenStorage.set(tokens);
    set({ tokens });
  },

  setUser: (user) => set({ user }),

  signOut: async () => {
    const { tokens } = get();
    await tokenStorage.clear();
    set({ user: null, tokens: null, status: 'signedOut' });
    if (tokens) {
      apiFetch('/v1/auth/logout', {
        method: 'POST',
        body: { refreshToken: tokens.refreshToken },
      }).catch(() => {});
    }
  },
}));
