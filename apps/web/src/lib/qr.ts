import { publicQrPageSchema, type PublicQrPage } from '@patudos/shared';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { apiGet, ApiRequestError, visitorIp } from './api';
import { copy } from './copy';
import { formatDateTime } from './format';
import { interpolate, t } from './i18n';

/**
 * The collar QR page, fetched once per request even though the page, `generateMetadata` and
 * the OG image all ask for it, on behalf of the visitor (their IP goes to the API). Unknown or
 * regenerated tokens (and suspended owners) → the 404 page.
 */
export const getPublicQr = cache(async (token: string): Promise<PublicQrPage> => {
  try {
    return await apiGet(`/v1/public/qr/${encodeURIComponent(token)}`, publicQrPageSchema, {
      ip: visitorIp(await headers()),
    });
  } catch (err) {
    if (err instanceof ApiRequestError && err.statusCode === 404) notFound();
    throw err;
  }
});

/** Public URL of the page itself (canonical, Open Graph, share buttons). */
export function qrPageUrl(token: string): string {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
  return `${site}/q/${encodeURIComponent(token)}`;
}

/**
 * What the collar page invites to share: nothing while the animal is not missing (the `/q`
 * link is private — decision 39 — and "help it get home" would raise a false alarm), and the
 * ACTIVE alert's public page `/a/<slug>` when it is, never the `/q` link.
 */
export function qrShare(
  page: PublicQrPage,
): { url: string; text: string; posterHref: string } | null {
  const alert = page.activeAlert;
  if (!alert) return null;
  return {
    url: alert.shareUrl,
    text: t('alerts.detail.shareText', {
      name: page.animal.name,
      when: formatDateTime(alert.lastSeenAt),
      url: alert.shareUrl,
    }),
    posterHref: `/a/${encodeURIComponent(alert.publicSlug)}/poster.pdf`,
  };
}

export function qrTitle(page: PublicQrPage): string {
  return interpolate(copy.qr.title, { name: page.animal.name });
}

/** Name and whether the animal is missing: never coordinates, addresses or contacts. */
export function qrDescription(page: PublicQrPage): string {
  const template = page.activeAlert ? copy.qr.descriptionMissing : copy.qr.description;
  return interpolate(template, { name: page.animal.name });
}
