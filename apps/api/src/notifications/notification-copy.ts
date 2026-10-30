import {
  healthReminderPayloadSchema,
  healthReminderText,
  lisbonTodayIso,
  type NotificationType,
  SPECIES,
  type Species,
  type Translate,
} from '@patudos/shared';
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

/** i18next-like `t` over one dictionary (dotted keys, `{{x}}` params; no plurals). */
function translator(dict: unknown): Translate {
  return (key, params = {}) => {
    const value = key
      .split('.')
      .reduce<unknown>(
        (node, k) => (node as Record<string, unknown> | undefined)?.[k],
        dict,
      );
    return typeof value === 'string' ? interpolate(value, params) : key;
  };
}

const isSpecies = (v: unknown): v is Species =>
  typeof v === 'string' && (SPECIES as readonly string[]).includes(v);

/**
 * Push title/body for a notification in the recipient's language. A `species` code in the
 * payload is shown as its translated label, lower-cased for the middle of a sentence
 * ("Um cão foi encontrado…"); the stored payload keeps the raw code.
 */
export function pushCopy(
  type: NotificationType,
  payload: Record<string, unknown>,
  locale: PushLocale,
  options: { todayIso?: string } = {},
): { title: string; body: string } {
  const dict = dictionaries[locale];
  if (type === 'HEALTH_REMINDER') {
    // Built from the payload's dates against the run's day (Lisbon), never stored as text.
    const parsed = healthReminderPayloadSchema.safeParse(payload);
    if (parsed.success) {
      return healthReminderText(
        parsed.data,
        options.todayIso ?? lisbonTodayIso(new Date()),
        translator(dict),
      );
    }
  }
  if (type === 'ORG_VERIFICATION') {
    // One type, three messages: approved, rejected or revoked (with the admin's reason).
    const copy = dict.notifications.ORG_VERIFICATION;
    const [title, body] =
      payload.status === 'VERIFIED'
        ? [copy.approvedTitle, copy.approvedBody]
        : payload.revoked === true
          ? [copy.revokedTitle, copy.revokedBody]
          : [copy.rejectedTitle, copy.rejectedBody];
    const reason =
      typeof payload.reason === 'string'
        ? payload.reason.trim().replace(/\.$/, '')
        : payload.reason;
    return { title, body: interpolate(body, { ...payload, reason }) };
  }
  const params = isSpecies(payload.species)
    ? {
        ...payload,
        species:
          dict.animals.species[payload.species].toLocaleLowerCase(locale),
      }
    : payload;
  return {
    title: interpolate(dict.notifications.pushTitle[type], params),
    body: interpolate(dict.notifications.types[type], params),
  };
}

/** Users' `locale` column is free text; anything but English falls back to pt-PT. */
export function toPushLocale(locale: string | null | undefined): PushLocale {
  return locale === 'en' ? 'en' : 'pt-PT';
}
