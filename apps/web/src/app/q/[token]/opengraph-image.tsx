import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { copy } from '@/lib/copy';
import { getPublicQr } from '@/lib/qr';
import { t } from '@/lib/i18n';

export const alt = 'Coleira Patudos: encontraste este animal?';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
// Like the page: a regenerated token must stop resolving at once.
export const dynamic = 'force-dynamic';

const RED = '#b91c1c';
const ORANGE = '#c2410c';

const PHOTO_WIDTH = 540;

/**
 * Loads the photo on the server and inlines it as JPEG: the OG renderer cannot decode the
 * WebP variants the API serves, and an unreachable MinIO must degrade to the text-only card.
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

export default async function OpenGraphImage({ params }: { params: Promise<{ token: string }> }) {
  // Unknown / regenerated tokens: getPublicQr() answers 404 via notFound().
  const { animal, activeAlert } = await getPublicQr((await params).token);
  const photo = animal.photos[0] ? await loadPhoto(animal.photos[0].medium.url) : null;
  const banner = activeAlert ? t('poster.missing') : t('qr.tagTitle');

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
        // eslint-disable-next-line @next/next/no-img-element -- rendered by ImageResponse, not a page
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
            background: activeAlert ? RED : ORANGE,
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
          {animal.name}
        </div>
        <div style={{ display: 'flex', fontSize: 36, color: '#6b5d52' }}>
          {t(`animals.species.${animal.species}`)}
        </div>
        <div style={{ display: 'flex', fontSize: 32, fontWeight: 600 }}>{copy.qr.ogBody}</div>
        <div style={{ display: 'flex', fontSize: 28, color: ORANGE, fontWeight: 700 }}>Patudos</div>
      </div>
    </div>,
    size,
  );
}
