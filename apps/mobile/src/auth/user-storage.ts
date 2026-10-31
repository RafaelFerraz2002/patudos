import { type PrivateUser, privateUserSchema } from '@patudos/shared';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

const KEY = 'patudos.session.user';

/**
 * The stored copy may come from an older build: every field added to the private profile since
 * gets its default here, or an offline start right after an update would lose the user (and with
 * it the emergency outbox) until the first `GET /me`. The API contract itself stays strict.
 */
const storedUserSchema = privateUserSchema.extend({
  healthReminders: z.boolean().default(true),
  // Before Google sign-in every account had a password (decision 244).
  authMethods: privateUserSchema.shape.authMethods.default(['PASSWORD']),
});

/**
 * Last known private profile, so an offline cold start still knows who is signed in (the outbox
 * needs the user id). `useMe` refetches and overwrites it whenever the API is reachable.
 */
export const userStorage = {
  async get(): Promise<PrivateUser | null> {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return null;
      const parsed = storedUserSchema.safeParse(JSON.parse(raw));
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
