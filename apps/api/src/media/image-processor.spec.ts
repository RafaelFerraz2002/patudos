import { PHOTO_VARIANT_SIZES, PHOTO_VARIANTS } from '@patudos/shared';
import sharp from 'sharp';
import { processImage } from './image-processor.js';

/** JPEG with copyright, description and GPS EXIF tags (what a phone camera writes). */
async function exifJpeg(width = 1600, height = 900): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: '#c2410c' },
  })
    .jpeg()
    .withExif({
      IFD0: { Copyright: 'test', ImageDescription: 'gps-test' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '41/1 9/1 0/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '8/1 36/1 0/1',
      },
    })
    .toBuffer();
}

describe('processImage', () => {
  it('produces metadata-free WebP variants bounded by their longest side', async () => {
    const input = await exifJpeg();
    const inputMeta = await sharp(input).metadata();
    expect(inputMeta.exif).toBeDefined();

    const result = await processImage(input);
    expect(result).toMatchObject({ width: 1600, height: 900 });

    for (const name of PHOTO_VARIANTS) {
      const variant = result.variants[name];
      const meta = await sharp(variant.buffer).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.width).toBe(variant.width);
      expect(meta.height).toBe(variant.height);

      const limit = PHOTO_VARIANT_SIZES[name];
      expect(Math.max(variant.width, variant.height)).toBeLessThanOrEqual(
        limit,
      );
      // Aspect ratio kept (16:9).
      expect(variant.width / variant.height).toBeCloseTo(16 / 9, 1);
    }
    expect(
      Math.max(result.variants.thumb.width, result.variants.thumb.height),
    ).toBeLessThanOrEqual(320);
    expect(result.variants.thumb.width).toBe(320);
    expect(result.variants.medium.width).toBe(1080);
    // Never enlarged: the original is only 1600 wide.
    expect(result.variants.large.width).toBe(1600);
  });

  it('applies the EXIF orientation and reports the rotated dimensions', async () => {
    const input = await sharp({
      create: { width: 800, height: 400, channels: 3, background: '#0f766e' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(input).metadata()).orientation).toBe(6);

    const result = await processImage(input);
    expect(result).toMatchObject({ width: 400, height: 800 });
    expect(result.variants.thumb).toMatchObject({ width: 160, height: 320 });
    const meta = await sharp(result.variants.large.buffer).metadata();
    expect(meta.orientation).toBeUndefined();
    expect(meta.width).toBe(400);
    expect(meta.height).toBe(800);
  });

  it('rejects bytes that are not an image', async () => {
    await expect(
      processImage(Buffer.from('definitely not an image', 'utf8')),
    ).rejects.toThrow();
    await expect(processImage(Buffer.alloc(0))).rejects.toThrow();
  });
});
