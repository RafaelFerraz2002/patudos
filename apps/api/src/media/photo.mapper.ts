import { ApiProperty } from '@nestjs/swagger';
import {
  PHOTO_VARIANTS,
  type Photo as PhotoDtoShape,
  type PhotoVariantName,
} from '@patudos/shared';
import { type Photo } from '../generated/prisma/client.js';
import { type StorageService } from '../storage/storage.service.js';

/** Shape stored in Photo.variants (JSON). Keys are relative to the public bucket. */
export interface StoredVariant {
  key: string;
  width: number;
  height: number;
}
export type StoredVariants = Record<PhotoVariantName, StoredVariant>;

export class PhotoVariantDto {
  @ApiProperty() url!: string;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
}

export class PhotoDto implements PhotoDtoShape {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: PhotoVariantDto }) thumb!: PhotoVariantDto;
  @ApiProperty({ type: PhotoVariantDto }) medium!: PhotoVariantDto;
  @ApiProperty({ type: PhotoVariantDto }) large!: PhotoVariantDto;
}

export function parseStoredVariants(json: unknown): StoredVariants | null {
  if (!json || typeof json !== 'object') return null;
  const v = json as Record<string, StoredVariant | undefined>;
  for (const name of PHOTO_VARIANTS) if (!v[name]?.key) return null;
  return v as StoredVariants;
}

/** Only READY photos become DTOs; anything else is treated as absent. */
export function toPhotoDto(
  photo: Pick<Photo, 'id' | 'status' | 'variants'>,
  storage: StorageService,
): PhotoDto | null {
  if (photo.status !== 'READY') return null;
  const variants = parseStoredVariants(photo.variants);
  if (!variants) return null;
  const dto = { id: photo.id } as PhotoDto;
  for (const name of PHOTO_VARIANTS) {
    const v = variants[name];
    dto[name] = {
      url: storage.publicUrl(v.key),
      width: v.width,
      height: v.height,
    };
  }
  return dto;
}

/** Every object key a photo owns (used when deleting). */
export function photoObjectKeys(
  photo: Pick<Photo, 'variants' | 'incomingKey'>,
): { public: string[]; incoming: string[] } {
  const variants = parseStoredVariants(photo.variants);
  return {
    public: variants ? PHOTO_VARIANTS.map((n) => variants[n].key) : [],
    incoming: photo.incomingKey ? [photo.incomingKey] : [],
  };
}
