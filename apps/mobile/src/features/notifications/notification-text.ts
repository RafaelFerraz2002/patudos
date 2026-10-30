import { type Notification, SPECIES, type Species } from '@patudos/shared';
import { formatKm } from '@/lib/format';

export type Translate = (key: string, options?: Record<string, unknown>) => string;

const isSpecies = (value: unknown): value is Species =>
  typeof value === 'string' && (SPECIES as readonly string[]).includes(value);

/**
 * One-line text of an in-app notification (`notifications.types.<type>` interpolated with the
 * payload, see NOTIFICATION_TYPES). Species codes are translated (lower case, mid-sentence) and
 * distances formatted with the locale. Missing fields become empty strings, never "{{x}}".
 */
export function notificationText(
  notification: Pick<Notification, 'type' | 'payload'>,
  t: Translate,
  locale: string,
): string {
  const { payload } = notification;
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
