import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { getPublicAlert } from '@/lib/alerts';
import { copy } from '@/lib/copy';
import { formatDateTime } from '@/lib/format';
import { t } from '@/lib/i18n';

export const alt = copy.og.alertAlt;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 60;

const RED = '#b91c1c';
const GREEN = '#15803d';

const PHOTO_WIDTH = 540;

/**
 * Loads the photo on the server and inlines it as JPEG: the OG renderer cannot decode the
 * WebP variants the API serves, and a slow or unreachable MinIO (e.g. a `localhost:9000` URL
 * seen from inside Docker) must degrade to the text-only card instead of failing.
 */
async function loadPhoto(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(PHOTO_WIDTH, size.height, { fit: 'cover' })
      .jpeg({ quality: 80 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  // Unknown / cancelled alerts: getPublicAlert() answers 404 via notFound().
  const alert = await getPublicAlert((await params).slug);
  const found = alert.status === 'FOUND';
  const photo = alert.photos[0] ? await loadPhoto(alert.photos[0].medium.url) : null;
  const banner = found ? t('alerts.status.FOUND').toLocaleUpperCase('pt-PT') : t('poster.missing');

  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        background: '#fffaf5',
        color: '#2b2118',
      }}
    >
      {photo ? (
        <img
          src={photo}
          alt=""
          width={PHOTO_WIDTH}
          height={size.height}
          style={{ width: PHOTO_WIDTH, height: size.height, objectFit: 'cover' }}
        />
      ) : null}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          flex: 1,
          padding: 56,
          gap: 24,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignSelf: 'flex-start',
            background: found ? GREEN : RED,
            color: '#ffffff',
            fontSize: 44,
            fontWeight: 700,
            padding: '12px 28px',
            borderRadius: 16,
          }}
        >
          {banner}
        </div>
        <div
          style={{ display: 'flex', fontSize: photo ? 88 : 110, fontWeight: 700, lineHeight: 1.05 }}
        >
          {alert.animal.name}
        </div>
        <div style={{ display: 'flex', fontSize: 36, color: '#6b5d52' }}>
          {t(`animals.species.${alert.animal.species}`)}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 32 }}>
          <span style={{ color: '#6b5d52' }}>{t('alerts.detail.lastSeen')}</span>
          <span style={{ fontWeight: 600 }}>{formatDateTime(alert.lastSeenAt)}</span>
        </div>
        <div style={{ display: 'flex', fontSize: 28, color: '#c2410c', fontWeight: 700 }}>
          {copy.brand}
        </div>
      </div>
    </div>,
    size,
  );
}
