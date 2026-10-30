import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import { getPublicOrganization, orgInitials } from '@/lib/organizations';

export const alt = copy.orgPage.ogAlt;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
// Like the page: a suspended or revoked organization must stop showing at once.
export const dynamic = 'force-dynamic';

const BLUE = '#1d4ed8';
const ORANGE = '#c2410c';
const LOGO_SIZE = 360;

/**
 * Loads the logo on the server and inlines it as JPEG (decision 30: the OG renderer cannot
 * decode the WebP variants the API serves). An unreachable MinIO degrades to the initials.
 */
async function loadLogo(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(LOGO_SIZE, LOGO_SIZE, { fit: 'cover' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  // Unknown / unverified / suspended: getPublicOrganization() answers 404 via notFound().
  const { organization: org } = await getPublicOrganization((await params).slug);
  const logo = org.logo ? await loadLogo(org.logo.medium.url) : null;

  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        height: '100%',
        padding: 64,
        gap: 56,
        background: '#fffaf5',
        color: '#2b2118',
      }}
    >
      {logo ? (
        <img
          src={logo}
          alt=""
          width={LOGO_SIZE}
          height={LOGO_SIZE}
          style={{ width: LOGO_SIZE, height: LOGO_SIZE, borderRadius: LOGO_SIZE / 2 }}
        />
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 'none',
            width: LOGO_SIZE,
            height: LOGO_SIZE,
            borderRadius: LOGO_SIZE / 2,
            background: BLUE,
            color: '#ffffff',
            fontSize: 150,
            fontWeight: 700,
          }}
        >
          {orgInitials(org.name)}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 24 }}>
        <div
          style={{
            display: 'flex',
            alignSelf: 'flex-start',
            background: BLUE,
            color: '#ffffff',
            fontSize: 36,
            fontWeight: 700,
            padding: '10px 24px',
            borderRadius: 16,
          }}
        >
          {t('org.badge.label').toLocaleUpperCase('pt-PT')}
        </div>
        <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>
          {org.name}
        </div>
        <div style={{ display: 'flex', fontSize: 36, color: '#6b5d52' }}>
          {t(`org.kind.${org.kind}`)}
        </div>
        <div style={{ display: 'flex', fontSize: 28, color: ORANGE, fontWeight: 700 }}>
          {copy.brand}
        </div>
      </div>
    </div>,
    size,
  );
}
