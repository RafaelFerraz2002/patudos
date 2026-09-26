import { publicAlertSchema, type PublicAlert } from '@patudos/shared';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { apiGet, ApiRequestError } from './api';
import { copy } from './copy';
import { formatDateTime } from './format';
import { interpolate, t } from './i18n';

/**
 * The public alert (ACTIVE or FOUND), fetched once per request even though the page and
 * `generateMetadata` both ask for it. Unknown / cancelled alerts → the 404 page.
 */
export const getPublicAlert = cache(async (slug: string): Promise<PublicAlert> => {
  try {
    return await apiGet(`/v1/public/alerts/${encodeURIComponent(slug)}`, publicAlertSchema);
  } catch (err) {
    if (err instanceof ApiRequestError && err.statusCode === 404) notFound();
    throw err;
  }
});

export function alertTitle(alert: PublicAlert): string {
  const template = alert.status === 'FOUND' ? copy.meta.titleFound : copy.meta.titleActive;
  return interpolate(template, { name: alert.animal.name });
}

/** Last-seen date only: the page's description never carries coordinates or addresses. */
export function alertDescription(alert: PublicAlert): string {
  return alert.status === 'FOUND'
    ? copy.meta.descriptionFound
    : interpolate(copy.meta.descriptionActive, { when: formatDateTime(alert.lastSeenAt) });
}

/** "Cão · Labrador · Médio · Preto, Branco · Macho" (unknown sex and breed are left out). */
export function animalAttributes(animal: PublicAlert['animal']): string {
  return [
    t(`animals.species.${animal.species}`),
    animal.breed?.namePt,
    t(`animals.size.${animal.size}`),
    animal.colors.map((c) => t(`animals.colors.${c}`)).join(', '),
    animal.sex === 'UNKNOWN' ? undefined : t(`animals.sex.${animal.sex}`),
  ]
    .filter(Boolean)
    .join(' · ');
}
