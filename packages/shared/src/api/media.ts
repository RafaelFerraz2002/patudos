import { z } from 'zod';

export const PHOTO_VARIANTS = ['thumb', 'medium', 'large'] as const;
export type PhotoVariantName = (typeof PHOTO_VARIANTS)[number];
/** Longest side, in pixels, of each variant. */
export const PHOTO_VARIANT_SIZES: Record<PhotoVariantName, number> = {
  thumb: 320,
  medium: 1080,
  large: 2048,
};

export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const UPLOAD_MAX_BYTES = 15 * 1024 * 1024;

export const photoVariantSchema = z.object({
  url: z.url(),
  width: z.number().int(),
  height: z.number().int(),
});

/** A processed photo as returned inside every DTO. Only READY photos are ever embedded. */
export const photoSchema = z.object({
  id: z.uuid(),
  thumb: photoVariantSchema,
  medium: photoVariantSchema,
  large: photoVariantSchema,
});
export type Photo = z.infer<typeof photoSchema>;

export const createUploadBodySchema = z.object({
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
  sizeBytes: z.number().int().positive().max(UPLOAD_MAX_BYTES),
});
export type CreateUploadBody = z.infer<typeof createUploadBodySchema>;

export const createUploadResponseSchema = z.object({
  photoId: z.uuid(),
  /** PUT the raw file here with the `headers` below. */
  uploadUrl: z.url(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});
export type CreateUploadResponse = z.infer<typeof createUploadResponseSchema>;

export const MEDIA_ERROR_CODES = {
  PHOTO_NOT_FOUND: 'PHOTO_NOT_FOUND',
  PHOTO_NOT_READY: 'PHOTO_NOT_READY',
  UPLOAD_MISSING: 'UPLOAD_MISSING',
  INVALID_IMAGE: 'INVALID_IMAGE',
} as const;
