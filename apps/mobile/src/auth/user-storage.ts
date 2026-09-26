import { type PrivateUser, privateUserSchema } from '@patudos/shared';
import * as SecureStore from 'expo-secure-store';

const KEY = 'patudos.session.user';

/**
 * Last known private profile, so an offline cold start still knows who is signed in (the outbox
 * needs the user id). `useMe` refetches and overwrites it whenever the API is reachable.
 */
export const userStorage = {
  async get(): Promise<PrivateUser | null> {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return null;
      const parsed = privateUserSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  },
  async set(user: PrivateUser): Promise<void> {
    await SecureStore.setItemAsync(KEY, JSON.stringify(user));
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(KEY);
  },
};
