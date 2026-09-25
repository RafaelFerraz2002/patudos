import {
  PHOTO_VARIANT_SIZES,
  PHOTO_VARIANTS,
  type PhotoVariantName,
} from '@patudos/shared';
import sharp from 'sharp';

export interface ProcessedVariant {
  buffer: Buffer;
  width: number;
  height: number;
}

export interface ProcessedImage {
  /** Dimensions of the original after EXIF orientation was applied. */
  width: number;
  height: number;
  variants: Record<PhotoVariantName, ProcessedVariant>;
}

export const VARIANT_CONTENT_TYPE = 'image/webp';
const WEBP_QUALITY = 82;

/**
 * Pure image pipeline (no Nest/DB): applies the EXIF orientation, drops every piece of
 * metadata (EXIF/GPS/ICC/XMP — we never call `withMetadata`) and produces the WebP variants,
 * each bounded by its longest side and never enlarged.
 * Rejects (sharp error) when the bytes are not a decodable image.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  const base = sharp(input, { failOn: 'error' }).rotate();
  const meta = await base.metadata();
  const swap = (meta.orientation ?? 1) >= 5;
  const width = swap ? meta.height : meta.width;
  const height = swap ? meta.width : meta.height;
  if (!width || !height) throw new Error('Image has no dimensions');

  const entries = await Promise.all(
    PHOTO_VARIANTS.map(async (name) => {
      const size = PHOTO_VARIANT_SIZES[name];
      const { data, info } = await base
        .clone()
        .resize({
          width: size,
          height: size,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer({ resolveWithObject: true });
      return [
        name,
        { buffer: data, width: info.width, height: info.height },
      ] as const;
    }),
  );

  return {
    width,
    height,
    variants: Object.fromEntries(entries) as ProcessedImage['variants'],
  };
}
