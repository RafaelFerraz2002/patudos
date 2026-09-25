import { DEFAULT_LOCALE, type Locale } from '@patudos/shared';
import { resources } from '@patudos/shared/i18n';
import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getStoredLocale } from './locale-storage';

export function detectLocale(languageTag: string | undefined | null): Locale {
  const tag = (languageTag ?? '').toLowerCase();
  if (tag.startsWith('pt')) return 'pt-PT';
  if (tag.startsWith('en')) return 'en';
  return DEFAULT_LOCALE;
}

export const i18n = createInstance();

export function initI18n() {
  if (i18n.isInitialized) return i18n;
  void i18n.use(initReactI18next).init({
    resources,
    // A locale saved from a previous session wins over the device language.
    lng: getStoredLocale() ?? detectLocale(getLocales()[0]?.languageTag),
    fallbackLng: DEFAULT_LOCALE,
    interpolation: { escapeValue: false },
    // Resources are bundled: initialise synchronously and never suspend a mounting tree.
    initAsync: false,
    react: { useSuspense: false },
  });
  return i18n;
}

export default i18n;
