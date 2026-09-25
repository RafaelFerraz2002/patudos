import { LOCALES, type Locale } from '@patudos/shared';
import * as SecureStore from 'expo-secure-store';

const KEY = 'patudos.locale';

/** Synchronous read so the very first render already uses the user's language. */
export function getStoredLocale(): Locale | null {
  try {
    const value = typeof SecureStore.getItem === 'function' ? SecureStore.getItem(KEY) : null;
    return value && (LOCALES as readonly string[]).includes(value) ? (value as Locale) : null;
  } catch {
    return null;
  }
}

export async function setStoredLocale(locale: Locale): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, locale);
  } catch {
    // Non-critical: the server still remembers the user's locale.
  }
}
