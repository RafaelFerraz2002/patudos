import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { AlertMap } from '@/components/AlertMap';
import { FoundGuidance } from '@/components/FoundGuidance';
import { HaveItForm } from '@/components/HaveItForm';
import { PhotoStrip } from '@/components/PhotoStrip';
import { ShareButtons } from '@/components/ShareButtons';
import { SightingForm } from '@/components/SightingForm';
import { StatusBadge } from '@/components/StatusBadge';
import { alertDescription, alertTitle, animalAttributes, getPublicAlert } from '@/lib/alerts';
import { copy } from '@/lib/copy';
import { visitorIp } from '@/lib/api';
import { formatDateTime, formatEuros } from '@/lib/format';
import { t } from '@/lib/i18n';
import { getNearbyPlaces } from '@/lib/places';

// Always fresh: status and sightings change, and a stale "DESAPARECIDO" helps nobody.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const alert = await getPublicAlert((await params).slug);
  const title = alertTitle(alert);
  const description = alertDescription(alert);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: alert.shareUrl },
    openGraph: { title, description, url: alert.shareUrl, type: 'article' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function AlertPage({ params }: Props) {
  const { slug } = await params;
  const alert = await getPublicAlert(slug);
  const active = alert.status === 'ACTIVE';
  // A FOUND alert comes without the last-seen point (often the owner's home) or the reward:
  // no map, only the photos and the happy ending (decision 50).
  const lastSeen = active ? alert.lastSeenLocation : null;
  const lastSeenWhen = formatDateTime(alert.lastSeenAt);
  // The nearest vets around the alert's public (already fuzzed) point; null never breaks the page.
  const places = lastSeen ? await getNearbyPlaces(lastSeen, visitorIp(await headers())) : null;

  return (
    <main className="alert">
      <StatusBadge status={alert.status} />
      <h1>{alert.animal.name}</h1>
      <p className="attributes">{animalAttributes(alert.animal)}</p>

      <PhotoStrip photos={alert.photos} name={alert.animal.name} />

      <dl className="card facts">
        <div>
          <dt>{t('alerts.detail.lastSeen')}</dt>
          <dd>
            <time dateTime={alert.lastSeenAt}>{lastSeenWhen}</time>
          </dd>
        </div>
        {active && alert.rewardCents ? (
          <div>
            <dt>{t('alerts.detail.reward')}</dt>
            <dd>{t('alerts.detail.rewardValue', { amount: formatEuros(alert.rewardCents) })}</dd>
          </div>
        ) : null}
        {alert.animal.distinctiveMarks ? (
          <div>
            <dt>{t('animals.detail.marks')}</dt>
            <dd>{alert.animal.distinctiveMarks}</dd>
          </div>
        ) : null}
      </dl>

      {alert.description ? <p className="description">{alert.description}</p> : null}

      {lastSeen ? (
        <section aria-labelledby="map-title">
          <h2 id="map-title">{copy.alert.mapTitle}</h2>
          <AlertMap
            mapLabel={copy.alert.mapLabel}
            lastSeen={lastSeen}
            lastSeenLabel={t('alerts.detail.lastSeenMarker')}
            sightings={alert.sightings.map((s) => ({
              id: s.id,
              lat: s.location.lat,
              lng: s.location.lng,
              seenAt: s.seenAt,
              label: `${t('sightings.item.approximate')} · ${formatDateTime(s.seenAt)}`,
            }))}
          />
          <ul className="legend">
            <li>
              <span className="legend__pin" aria-hidden="true" /> {copy.alert.legendLastSeen}
            </li>
            <li>
              <span className="legend__circle" aria-hidden="true" /> {copy.alert.legendSightings}
            </li>
          </ul>
          <p className="hint">
            {alert.sightings.length > 0
              ? t('alerts.detail.sightingsTitle', { count: alert.sightings.length })
              : active
                ? t('alerts.detail.noSightings')
                : null}
          </p>
        </section>
      ) : null}

      <section aria-labelledby="help-title">
        {lastSeen ? (
          <>
            <h2 id="help-title">{copy.alert.helpTitle}</h2>
            {/* "Tenho este animal" first and filled: it is the action that brings the animal home. */}
            <HaveItForm
              url={`/api/alerts/${encodeURIComponent(alert.publicSlug)}/have-it`}
              initialCenter={lastSeen}
            />
            <SightingForm
              slug={alert.publicSlug}
              initialCenter={lastSeen}
              lastSeenAt={alert.lastSeenAt}
            />
          </>
        ) : (
          <h2 id="help-title" className="found-line">
            {copy.alert.alreadyFound}
          </h2>
        )}
      </section>

      {active ? (
        <section aria-labelledby="share-title">
          <h2 id="share-title">{copy.alert.shareTitle}</h2>
          <ShareButtons
            shareUrl={alert.shareUrl}
            text={t('alerts.detail.shareText', {
              name: alert.animal.name,
              when: lastSeenWhen,
              url: alert.shareUrl,
            })}
            posterHref={`/a/${encodeURIComponent(alert.publicSlug)}/poster.pdf`}
          />
        </section>
      ) : null}

      {/* The fallback when the owner cannot be reached: after the forms that reach the owner and
          after sharing, which is what most visitors of a shared link came to do (PLAN §8, 137). */}
      {lastSeen ? (
        <section aria-labelledby="guidance-title">
          <h2 id="guidance-title">{copy.alert.guidanceTitle}</h2>
          <FoundGuidance initial={places} point={lastSeen} origin="lastSeen" showLocateButton />
        </section>
      ) : null}
    </main>
  );
}
