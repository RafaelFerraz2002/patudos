import type { Photo } from '@patudos/shared';
import { copy } from '@/lib/copy';
import { interpolate } from '@/lib/i18n';

/**
 * Plain `<img>`s of the medium variant: the API already serves resized, EXIF-free WebP, so
 * Next's optimizer (and allow-listing the MinIO host) would add nothing but a proxy hop.
 */
export function PhotoStrip({ photos, name }: { photos: Photo[]; name: string }) {
  if (photos.length === 0) return null;
  return (
    <ul className="photos">
      {photos.map((photo, i) => (
        <li key={photo.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- see the comment above */}
          <img
            src={photo.medium.url}
            width={photo.medium.width}
            height={photo.medium.height}
            alt={interpolate(copy.alert.photoAlt, { index: i + 1, name })}
            loading={i === 0 ? 'eager' : 'lazy'}
            decoding="async"
          />
        </li>
      ))}
    </ul>
  );
}
