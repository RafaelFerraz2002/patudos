import {
  isHttpUrl,
  publicOrganizationPageSchema,
  type PublicOrganization,
  type PublicOrganizationPage,
  type PublicOrgFoundReport,
} from '@patudos/shared';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { animalAttributes } from './alerts';
import { apiGet, ApiRequestError, visitorIp } from './api';
import { copy } from './copy';
import { interpolate, t } from './i18n';

/**
 * The public page of a verified organization, fetched once per request even though the page,
 * `generateMetadata` and the OG image all ask for it, on behalf of the visitor (their IP goes
 * to the API). Unknown slugs, organizations that are not (or no longer) verified and suspended
 * accounts all answer 404 → the not-found page.
 */
export const getPublicOrganization = cache(
  async (slug: string): Promise<PublicOrganizationPage> => {
    try {
      return await apiGet(
        `/v1/public/organizations/${encodeURIComponent(slug)}`,
        publicOrganizationPageSchema,
        { ip: visitorIp(await headers()) },
      );
    } catch (err) {
      if (err instanceof ApiRequestError && err.statusCode === 404) notFound();
      throw err;
    }
  },
);

/**
 * The website as a link target, or null when it is not an `http(s)` URL. The API already
 * refuses anything else on write; this keeps a `javascript:` link off the page even so.
 */
export function safeWebsite(url: string | null | undefined): string | null {
  if (!url || !isHttpUrl(url)) return null;
  return new URL(url).href;
}

/**
 * Opening hours are free text over several lines: one entry per non-blank line, trimmed.
 * The text stays as typed — React escapes it when it renders.
 */
export function openingHoursLines(hours: string | null | undefined): string[] {
  if (!hours) return [];
  return hours
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Words skipped when picking initials ("Associação Patas de Exemplo" → "AP"). */
const CONNECTORS = new Set(['a', 'as', 'o', 'os', 'de', 'da', 'das', 'do', 'dos', 'e']);

/** One or two letters for the logo placeholder when the organization has no logo. */
export function orgInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const significant = words.filter((w) => !CONNECTORS.has(w.toLocaleLowerCase('pt-PT')));
  return (significant.length > 0 ? significant : words)
    .slice(0, 2)
    .map((w) => w.charAt(0).toLocaleUpperCase('pt-PT'))
    .join('');
}

export function orgTitle(org: Pick<PublicOrganization, 'name'>): string {
  return interpolate(copy.orgPage.title, { name: org.name });
}

/** Kind and address: both public (it is a service, not a home — decision O5). */
export function orgDescription(org: Pick<PublicOrganization, 'kind' | 'addressText'>): string {
  return `${t(`org.kind.${org.kind}`)} · ${org.addressText}`;
}

/** "Cão · Médio · Preto, Branco · Macho" (found reports have no breed; unknown sex left out). */
export function foundReportAttributes(report: PublicOrgFoundReport): string {
  return animalAttributes({ ...report, breed: null });
}

/** "Está em <organização>" for animals in its care; what the reporter saw otherwise. */
export function heldAtLine(
  report: Pick<PublicOrgFoundReport, 'custody'>,
  org: Pick<PublicOrganization, 'name'>,
): string {
  return report.custody === 'WITH_ME'
    ? t('org.heldAt', { name: org.name })
    : `${t('found.detail.custody')}: ${t(`found.form.custody${report.custody}`)}`;
}

/** OpenStreetMap directions to the exact (public) point. */
export function directionsUrl(location: { lat: number; lng: number }): string {
  return `https://www.openstreetmap.org/directions?to=${location.lat},${location.lng}`;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/\s+/g, '')}`;
}

/** "+351 200 000 001" for Portuguese numbers; anything else as stored. */
export function formatPhone(phone: string): string {
  const pt = /^\+351(\d{3})(\d{3})(\d{3})$/.exec(phone.replace(/\s+/g, ''));
  return pt ? `+351 ${pt[1]} ${pt[2]} ${pt[3]}` : phone;
}

/** The organization's profile in the app (an Expo Router path, decision 40's pattern). */
export function orgAppUrl(slug: string): string {
  return `patudos://organizations/${encodeURIComponent(slug)}`;
}

/** Public URL of the page itself (canonical, Open Graph). */
export function orgPageUrl(slug: string): string {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
  return `${site}/o/${encodeURIComponent(slug)}`;
}
