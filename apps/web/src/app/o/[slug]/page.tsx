import type { Metadata } from 'next';
import { AlertMap } from '@/components/AlertMap';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { copy } from '@/lib/copy';
import { formatDate, formatDateTime } from '@/lib/format';
import { interpolate, t } from '@/lib/i18n';
import {
  directionsUrl,
  formatPhone,
  foundReportAttributes,
  getPublicOrganization,
  heldAtLine,
  openingHoursLines,
  orgAppUrl,
  orgDescription,
  orgInitials,
  orgPageUrl,
  orgTitle,
  safeWebsite,
  telHref,
} from '@/lib/organizations';

// Always fresh: a suspended or revoked organization must disappear at once, and the list of
// animals in its care changes.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { organization: org } = await getPublicOrganization((await params).slug);
  const title = orgTitle(org);
  const description = orgDescription(org);
  const url = orgPageUrl(org.publicSlug);
  // Indexable on purpose (unlike /q): it is the public page of a service.
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'profile' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function OrganizationPage({ params }: Props) {
  const { slug } = await params;
  const { organization: org, foundReports } = await getPublicOrganization(slug);
  const website = safeWebsite(org.website);
  const hours = openingHoursLines(org.openingHours);

  return (
    <main className="alert org">
      <header className="org-header">
        {org.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API (PhotoStrip)
          <img
            className="org-logo"
            src={org.logo.thumb.url}
            width={96}
            height={96}
            alt={t('org.profile.logoA11y', { name: org.name })}
          />
        ) : (
          <span className="org-logo org-logo--initials" aria-hidden="true">
            {orgInitials(org.name)}
          </span>
        )}
        <div>
          <h1>{org.name}</h1>
          <p className="org-kind">
            <VerifiedBadge />
            <span>{t(`org.kind.${org.kind}`)}</span>
          </p>
          <p className="org-verified-since">
            {interpolate(copy.orgPage.verifiedSince, { date: formatDate(org.verifiedAt) })}
          </p>
        </div>
      </header>

      {org.description ? (
        <section aria-labelledby="about-title">
          <h2 id="about-title" className="visually-hidden">
            {t('org.profile.about')}
          </h2>
          <p className="description">{org.description}</p>
        </section>
      ) : null}

      <section aria-labelledby="contact-title">
        <h2 id="contact-title">{copy.orgPage.contactTitle}</h2>
        <div className="org-actions">
          <a className="button" href={telHref(org.phone)}>
            {t('org.profile.call')}
          </a>
          <a
            className="button button--secondary"
            href={directionsUrl(org.location)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('org.profile.directions')}
            <span className="visually-hidden"> {copy.share.newWindow}</span>
          </a>
          {website ? (
            <a
              className="button button--secondary"
              href={website}
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              {t('org.profile.website')}
              <span className="visually-hidden"> {copy.share.newWindow}</span>
            </a>
          ) : null}
          {org.contactEmail ? (
            <a className="button button--secondary" href={`mailto:${org.contactEmail}`}>
              {t('org.profile.email')}
            </a>
          ) : null}
        </div>

        <dl className="card facts">
          <div>
            <dt>{t('org.profile.address')}</dt>
            <dd>{org.addressText}</dd>
          </div>
          <div>
            <dt>{copy.orgPage.phone}</dt>
            <dd>
              <a href={telHref(org.phone)}>{formatPhone(org.phone)}</a>
            </dd>
          </div>
          {org.contactEmail ? (
            <div>
              <dt>{t('org.profile.email')}</dt>
              <dd>
                <a href={`mailto:${org.contactEmail}`}>{org.contactEmail}</a>
              </dd>
            </div>
          ) : null}
          {hours.length > 0 ? (
            <div>
              <dt>{t('org.profile.openingHours')}</dt>
              <dd>
                <ul className="org-hours">
                  {hours.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section aria-labelledby="map-title">
        <h2 id="map-title">{copy.orgPage.mapTitle}</h2>
        {/* The exact point: an organization's address is public (decision O5). */}
        <AlertMap
          mapLabel={t('org.profile.mapLabel', { name: org.name })}
          lastSeen={org.location}
          lastSeenLabel={org.name}
          sightings={[]}
        />
      </section>

      <section aria-labelledby="found-title">
        <h2 id="found-title">{t('org.profile.foundReports')}</h2>
        {foundReports.length === 0 ? (
          <p className="hint">{t('org.profile.foundReportsEmpty')}</p>
        ) : (
          <>
            <p className="hint">{copy.orgPage.foundReportsIntro}</p>
            <ul className="org-found">
              {foundReports.map((report) => {
                const attributes = foundReportAttributes(report);
                const photo = report.photos[0];
                return (
                  <li key={report.id} className="card org-found__item">
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- see PhotoStrip
                      <img
                        className="org-found__photo"
                        src={photo.thumb.url}
                        width={photo.thumb.width}
                        height={photo.thumb.height}
                        alt={interpolate(copy.orgPage.photoAlt, { attributes })}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span className="org-found__photo org-found__photo--empty">
                        {copy.orgPage.noPhoto}
                      </span>
                    )}
                    <div className="org-found__body">
                      <p className="org-found__title">{attributes}</p>
                      <p className="org-found__held">{heldAtLine(report, org)}</p>
                      <p className="org-found__date">
                        <time dateTime={report.foundAt}>
                          {interpolate(copy.orgPage.foundAt, {
                            when: formatDateTime(report.foundAt),
                          })}
                        </time>
                      </p>
                      {report.note ? <p className="org-found__note">{report.note}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="app-title">
        <h2 id="app-title">{copy.orgPage.appTitle}</h2>
        <a className="button button--secondary" href={orgAppUrl(org.publicSlug)}>
          {copy.orgPage.openInApp}
        </a>
      </section>
    </main>
  );
}
