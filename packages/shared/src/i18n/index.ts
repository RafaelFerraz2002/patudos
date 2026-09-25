import { en } from './en.js';
import { ptPT } from './pt-PT.js';

export const resources = {
  'pt-PT': { translation: ptPT },
  en: { translation: en },
} as const;

export type TranslationKeys = typeof ptPT;
export { ptPT, en };
