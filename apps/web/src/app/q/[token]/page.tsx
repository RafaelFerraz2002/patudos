import type { Metadata } from 'next';
import { PhotoStrip } from '@/components/PhotoStrip';
import { QrFoundForm } from '@/components/QrFoundForm';
import { ShareButtons } from '@/components/ShareButtons';
import { StatusBadge } from '@/components/StatusBadge';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { animalAttributes } from '@/lib/alerts';
import { copy } from '@/lib/copy';
import { interpolate, sexContext, t } from '@/lib/i18n';
import { getPublicQr, qrDescription, qrPageUrl, qrShare, qrTitle } from '@/lib/qr';
import { SIGHTING_FORM_ANCHOR } from '@/lib/submit';

// Never cached: a regenerated token must stop working at once, and the alert state changes.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const page = await getPublicQr(token);
  const title = qrTitle(page);
  const description = qrDescription(page);
  const url = qrPageUrl(token);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    // The link is shared on purpose (it is printed on the collar), but it is not for search engines.
    robots: { index: false, follow: false },
    openGraph: { title, description, url, type: 'profile' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function QrPage({ params }: Props) {
  const { token } = await params;
  const page = await getPublicQr(token);
  const { animal, activeAlert, appUrl } = page;
  const share = qrShare(page);
  const alertHref = activeAlert ? `/a/${encodeURIComponent(activeAlert.publicSlug)}` : null;

  return (
    <main className="alert qr">
      {activeAlert && alertHref ? (
        <section className="card qr-alert" aria-labelledby="qr-alert-title">
          <StatusBadge status={activeAlert.status} />
          <p id="qr-alert-title" className="qr-alert__text">
            {t('qr.found.activeAlertBanner', {
              name: animal.name,
              context: sexContext(animal.sex),
            })}
          </p>
          <div className="qr-alert__links">
            {/* Plain links: a full load lets the alert page open its form from the fragment. */}
            <a className="button" href={alertHref}>
              {copy.qr.viewAlert}
            </a>
            <a className="button button--secondary" href={`${alertHref}#${SIGHTING_FORM_ANCHOR}`}>
              {t('alerts.detail.iSawIt')}
            </a>
          </div>
        </section>
      ) : null}

      <h1>{animal.name}</h1>
      <p className="attributes">{animalAttributes(animal)}</p>
      {animal.owner.org ? (
        // A verified organization owns the animal (a shelter's resident, say): link to its page.
        <p className="qr-owner">
          {copy.qr.ownerLabel}{' '}
          <a href={`/o/${encodeURIComponent(animal.owner.org.publicSlug)}`}>
            {animal.owner.org.name}
          </a>{' '}
          <VerifiedBadge />
        </p>
      ) : (
        <p className="qr-owner">{interpolate(copy.qr.owner, { name: animal.owner.displayName })}</p>
      )}

      <PhotoStrip photos={animal.photos} name={animal.name} />

      {animal.distinctiveMarks ? (
        <dl className="card facts">
          <div>
            <dt>{t('animals.detail.marks')}</dt>
            <dd>{animal.distinctiveMarks}</dd>
          </div>
        </dl>
      ) : null}

      <section aria-label={t('qr.found.title')}>
        <QrFoundForm token={token} name={animal.name} />
      </section>

      <section aria-labelledby="app-title">
        <h2 id="app-title">{copy.qr.appTitle}</h2>
        <a className="button button--secondary" href={appUrl}>
          {t('qr.found.openInApp')}
        </a>
      </section>

      {share ? (
        <section aria-labelledby="share-title">
          <h2 id="share-title">{interpolate(copy.qr.shareTitle, { name: animal.name })}</h2>
          <ShareButtons shareUrl={share.url} text={share.text} posterHref={share.posterHref} />
        </section>
      ) : null}
    </main>
  );
}
