import { type NotificationType } from '@patudos/shared';
import { en, ptPT } from '@patudos/shared/i18n';

export type PushLocale = 'pt-PT' | 'en';

const dictionaries = { 'pt-PT': ptPT, en } as const;

/** Replaces every `{{key}}` (i18next syntax) with `params[key]`; missing keys render as ''. */
export function interpolate(
  template: string,
  params: Record<string, unknown>,
): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const value = params[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

/** Push title/body for a notification in the recipient's language. */
export function pushCopy(
  type: NotificationType,
  payload: Record<string, unknown>,
  locale: PushLocale,
): { title: string; body: string } {
  const dict = dictionaries[locale].notifications;
  return {
    title: interpolate(dict.pushTitle[type], payload),
    body: interpolate(dict.types[type], payload),
  };
}

/** Users' `locale` column is free text; anything but English falls back to pt-PT. */
export function toPushLocale(locale: string | null | undefined): PushLocale {
  return locale === 'en' ? 'en' : 'pt-PT';
}
