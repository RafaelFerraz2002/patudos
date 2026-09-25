import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  MEDIA_ERROR_CODES,
  PHOTO_VARIANTS,
  UPLOAD_MAX_BYTES,
} from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import { type Photo, type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { type CreateUploadResponseDto } from './dto/upload.dto.js';
import {
  processImage,
  type ProcessedImage,
  VARIANT_CONTENT_TYPE,
} from './image-processor.js';
import {
  type PhotoDto,
  photoObjectKeys,
  type StoredVariants,
  toPhotoDto,
} from './photo.mapper.js';

/** How long a presigned upload URL stays valid. */
export const UPLOAD_URL_TTL_SECONDS = 300;

export const incomingKeyFor = (photoId: string) => `uploads/${photoId}`;
export const variantKeyFor = (photoId: string, variant: string) =>
  `photos/${photoId}/${variant}.webp`;

/** 404 for unknown, foreign or malformed ids alike: never reveal that a photo exists. */
export const photoNotFound = () =>
  new AppError(
    MEDIA_ERROR_CODES.PHOTO_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Photo not found',
  );

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Step 1: reserve a Photo row and hand out a presigned PUT to the private bucket. */
  async createUpload(
    ownerId: string,
    contentType: string,
  ): Promise<CreateUploadResponseDto> {
    const id = randomUUID();
    const incomingKey = incomingKeyFor(id);
    const photo = await this.prisma.photo.create({
      data: { id, ownerId, contentType, status: 'PENDING', incomingKey },
      select: { id: true },
    });
    const expiresAt = new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000);
    const uploadUrl = await this.storage.presignPut(
      'incoming',
      incomingKey,
      UPLOAD_URL_TTL_SECONDS,
    );
    return {
      photoId: photo.id,
      uploadUrl,
      headers: { 'content-type': contentType },
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Step 2: the client finished the PUT. Reads the original from the private bucket,
   * strips metadata, writes the WebP variants to the public bucket and deletes the original.
   * Idempotent: a READY photo is returned as is.
   */
  async completeUpload(ownerId: string, photoId: string): Promise<PhotoDto> {
    const photo = await this.findOwned(ownerId, photoId);
    if (photo.status === 'READY') return this.toDtoOrThrow(photo);
    return this.processUploadedPhoto(photo);
  }

  /**
   * Processes a PENDING/FAILED photo whose original is expected in the incoming bucket.
   * Exposed for the seed script; callers must have checked ownership already.
   */
  async processUploadedPhoto(
    photo: Pick<Photo, 'id' | 'status' | 'incomingKey' | 'variants'>,
  ): Promise<PhotoDto> {
    const incomingKey = photo.incomingKey ?? incomingKeyFor(photo.id);
    const size = await this.storage.objectSize('incoming', incomingKey);
    if (size === null) {
      throw new AppError(
        MEDIA_ERROR_CODES.UPLOAD_MISSING,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'No file was uploaded for this photo',
      );
    }
    if (size > UPLOAD_MAX_BYTES) {
      await this.markFailed(photo.id, incomingKey);
      throw new AppError(
        MEDIA_ERROR_CODES.INVALID_IMAGE,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Uploaded file is too large',
        { maxBytes: UPLOAD_MAX_BYTES, sizeBytes: size },
      );
    }

    const original = await this.storage.getObject('incoming', incomingKey);
    let processed: ProcessedImage;
    try {
      processed = await processImage(original);
    } catch (err) {
      this.logger.warn(
        `photo ${photo.id}: not a decodable image — ${err instanceof Error ? err.message : err}`,
      );
      await this.markFailed(photo.id, incomingKey);
      throw new AppError(
        MEDIA_ERROR_CODES.INVALID_IMAGE,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Uploaded file is not a valid image',
      );
    }

    return this.storeProcessed(photo.id, incomingKey, processed);
  }

  /**
   * Writes already-processed variants to the public bucket and marks the row READY.
   * Also used by the seed, which processes local files without an incoming object.
   */
  async storeProcessed(
    photoId: string,
    incomingKey: string | null,
    processed: ProcessedImage,
  ): Promise<PhotoDto> {
    const variants = {} as StoredVariants;
    await Promise.all(
      PHOTO_VARIANTS.map(async (name) => {
        const v = processed.variants[name];
        const key = variantKeyFor(photoId, name);
        await this.storage.putObject(
          'public',
          key,
          v.buffer,
          VARIANT_CONTENT_TYPE,
        );
        variants[name] = { key, width: v.width, height: v.height };
      }),
    );
    if (incomingKey) await this.deleteIncoming(incomingKey);

    const updated = await this.prisma.photo.update({
      where: { id: photoId },
      data: {
        status: 'READY',
        incomingKey: null,
        variants: variants as unknown as Prisma.InputJsonValue,
        width: processed.width,
        height: processed.height,
      },
    });
    return this.toDtoOrThrow(updated);
  }

  async getPhoto(ownerId: string, photoId: string): Promise<PhotoDto> {
    const photo = await this.findOwned(ownerId, photoId);
    if (photo.status !== 'READY') {
      throw new AppError(
        MEDIA_ERROR_CODES.PHOTO_NOT_READY,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Photo not processed yet',
      );
    }
    return this.toDtoOrThrow(photo);
  }

  /** Removes the row (links cascade) and, best effort, every object it owns. */
  async deletePhoto(ownerId: string, photoId: string): Promise<void> {
    const photo = await this.findOwned(ownerId, photoId);
    await this.prisma.photo.delete({ where: { id: photo.id } });
    const keys = photoObjectKeys(photo);
    try {
      if (keys.public.length)
        await this.storage.deleteObjects('public', keys.public);
      if (keys.incoming.length)
        await this.storage.deleteObjects('incoming', keys.incoming);
    } catch (err) {
      this.logger.error(
        `orphaned objects after deleting photo ${photo.id}: ${[...keys.public, ...keys.incoming].join(',')} — ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  /** Owner-scoped lookup; a photo that is not yours does not exist. */
  private async findOwned(ownerId: string, photoId: string): Promise<Photo> {
    const photo = await this.prisma.photo.findFirst({
      where: { id: photoId, ownerId },
    });
    if (!photo) throw photoNotFound();
    return photo;
  }

  private toDtoOrThrow(photo: Photo): PhotoDto {
    const dto = toPhotoDto(photo, this.storage);
    if (!dto) throw photoNotFound();
    return dto;
  }

  private async markFailed(photoId: string, incomingKey: string) {
    await this.prisma.photo.update({
      where: { id: photoId },
      data: { status: 'FAILED', incomingKey: null },
    });
    await this.deleteIncoming(incomingKey);
  }

  private async deleteIncoming(incomingKey: string) {
    try {
      await this.storage.deleteObjects('incoming', [incomingKey]);
    } catch (err) {
      this.logger.error(
        `could not delete incoming object ${incomingKey} — ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
