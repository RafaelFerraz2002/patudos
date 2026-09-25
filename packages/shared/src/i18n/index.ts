import { en } from './en/index.js';
import { ptPT } from './pt-PT/index.js';

export const resources = {
  'pt-PT': { translation: ptPT },
  en: { translation: en },
} as const;

export type TranslationKeys = typeof ptPT;
export type { DeepStringify } from './types.js';
export { ptPT, en };
