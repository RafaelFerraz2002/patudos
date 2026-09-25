import { type AuthTokens, authTokensSchema } from '@patudos/shared';
import * as SecureStore from 'expo-secure-store';

const KEY = 'patudos.session.tokens';

/** Tokens live in the device keychain/keystore; the user profile is refetched on start. */
export const tokenStorage = {
  async get(): Promise<AuthTokens | null> {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return null;
      const parsed = authTokensSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  },
  async set(tokens: AuthTokens): Promise<void> {
    await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(KEY);
  },
};
