import {
  healthReminderPayloadSchema,
  healthReminderText,
  localTodayIso,
  type Notification,
  SPECIES,
  type Species,
} from '@patudos/shared';
import { formatKm } from '@/lib/format';

export type Translate = (key: string, options?: Record<string, unknown>) => string;

const isSpecies = (value: unknown): value is Species =>
  typeof value === 'string' && (SPECIES as readonly string[]).includes(value);

/**
 * One-line text of an in-app notification (`notifications.types.<type>` interpolated with the
 * payload, see NOTIFICATION_TYPES). Species codes are translated (lower case, mid-sentence) and
 * distances formatted with the locale. Missing fields become empty strings, never "{{x}}".
 * A HEALTH_REMINDER is rebuilt from its dates against `today` (the phone's day), so a row read
 * days later says "dia 06/11", not "hoje" (R8).
 */
export function notificationText(
  notification: Pick<Notification, 'type' | 'payload'>,
  t: Translate,
  locale: string,
  today: string = localTodayIso(new Date()),
): string {
  const { payload } = notification;
  if (notification.type === 'HEALTH_REMINDER') {
    const parsed = healthReminderPayloadSchema.safeParse(payload);
    if (parsed.success) {
      const { title, body } = healthReminderText(parsed.data, today, t);
      return `${title}. ${body}`;
    }
  }
  if (notification.type === 'ORG_VERIFICATION') {
    if (payload.status === 'VERIFIED') return t('notifications.ORG_VERIFICATION.approvedTitle');
    // A revoked verification is not a rejected request (no "resubmit" invitation).
    const kind = payload.revoked === true ? 'revoked' : 'rejected';
    const title = t(`notifications.ORG_VERIFICATION.${kind}Title`);
    return typeof payload.reason === 'string' && payload.reason.trim()
      ? `${title}. ${t(`notifications.ORG_VERIFICATION.${kind}Body`, { reason: payload.reason.trim().replace(/\.$/, '') })}`
      : title;
  }
  const text = (key: string) => {
    const value = payload[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  };
  const distance = payload.distanceKm;
  return t(`notifications.types.${notification.type}`, {
    animalName: text('animalName'),
    fromName: text('fromName'),
    preview: text('preview'),
    score: text('score'),
    species: isSpecies(payload.species)
      ? t(`animals.species.${payload.species}`).toLocaleLowerCase(locale)
      : '',
    distanceKm:
      typeof distance === 'number' && Number.isFinite(distance) ? formatKm(distance, locale) : '',
  });
}
