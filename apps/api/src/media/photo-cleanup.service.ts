import { Injectable, Logger } from '@nestjs/common';
import { type Photo, type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { photoObjectKeys } from './photo.mapper.js';
import { unreferencedSql } from './photo-links.js';

/** The daily sweep only deletes unlinked photos created more than this many days ago. */
export const PHOTO_UNUSED_GRACE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Interactive transaction timeout for one sweep batch (Prisma's default is 5 s). */
const SWEEP_BATCH_TIMEOUT_MS = 30_000;

type DeletedPhoto = Pick<Photo, 'id' | 'variants' | 'incomingKey'>;

export interface PhotoSweepResult {
  /** Photo rows deleted. */
  photos: number;
  /** Storage objects deleted (public variants and incoming originals). */
  objects: number;
  /** Storage delete requests that failed (their keys are in the error log). */
  storageFailures: number;
}

/**
 * Deletes photos that no content links to any more (PHOTO_LINKS): right after content is
 * removed (`deleteIfUnreferenced`, with the ids collected before), and daily for whatever is
 * left (`sweep`). Row first, objects after; a storage failure never fails the caller.
 */
@Injectable()
export class PhotoCleanupService {
  private readonly logger = new Logger(PhotoCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Deletes those of `photoIds` that nothing links to, with their objects. Call it after the
   * transaction that unlinked them has committed. Returns how many photos were deleted;
   * never throws (a failure is logged, and the daily sweep picks the photo up later).
   */
  async deleteIfUnreferenced(photoIds: readonly string[]): Promise<number> {
    const ids = [...new Set(photoIds)];
    if (!ids.length) return 0;
    try {
      const deleted = await this.prisma.$transaction(async (tx) => {
        // Lock the rows before the DELETE. The link tables reference Photo with ON DELETE
        // CASCADE (sighting, avatar and logo: SET NULL). Without the lock, under READ
        // COMMITTED, a DELETE … NOT EXISTS does not see a link inserted by a transaction that
        // has not committed yet: it waits on that row's FK lock, then deletes the photo anyway
        // and the cascade removes (or nulls) the link that was just committed. With FOR UPDATE
        // first, the DELETE (next statement, new snapshot) sees committed links, and whoever
        // links the photo after the lock waits and gets an FK error once it is gone.
        await tx.$queryRaw`SELECT id FROM "Photo" WHERE id = ANY(${ids}::uuid[]) FOR UPDATE`;
        return this.deleteUnreferenced(tx, ids);
      });
      await this.deleteObjects(deleted);
      return deleted.length;
    } catch (err) {
      this.logger.error(
        `could not clean up photos ${ids.join(',')} — ${err instanceof Error ? err.message : err}`,
      );
      return 0;
    }
  }

  /**
   * Deletes, in batches, every photo created before `now − PHOTO_UNUSED_GRACE_DAYS` that
   * nothing links to, whatever its status (READY, PENDING, FAILED), with its objects.
   */
  async sweep(now: Date, batchSize = 500): Promise<PhotoSweepResult> {
    const cutoff = new Date(now.getTime() - PHOTO_UNUSED_GRACE_DAYS * DAY_MS);
    const result: PhotoSweepResult = {
      photos: 0,
      objects: 0,
      storageFailures: 0,
    };
    for (let batch = 1; ; batch++) {
      let outcome: { selected: number; deleted: DeletedPhoto[] };
      try {
        outcome = await this.prisma.$transaction(
          async (tx) => {
            // Same lock as deleteIfUnreferenced (see there); SKIP LOCKED leaves rows another
            // transaction is working on for the next run.
            const rows = await tx.$queryRaw<{ id: string }[]>`
              SELECT p.id FROM "Photo" p
              WHERE p."createdAt" < ${cutoff} AND ${unreferencedSql('p')}
              ORDER BY p."createdAt"
              LIMIT ${batchSize}
              FOR UPDATE SKIP LOCKED`;
            const ids = rows.map((r) => r.id);
            return {
              selected: ids.length,
              deleted: ids.length ? await this.deleteUnreferenced(tx, ids) : [],
            };
          },
          { timeout: SWEEP_BATCH_TIMEOUT_MS },
        );
      } catch (err) {
        this.logger.error(
          `photo sweep failed at batch ${batch} (${result.photos} photos deleted before it) — ${err instanceof Error ? err.message : err}`,
        );
        throw err;
      }
      const { selected, deleted } = outcome;
      const objects = await this.deleteObjects(deleted);
      result.photos += deleted.length;
      result.objects += objects.deleted;
      result.storageFailures += objects.failures;
      // A short batch means nothing older is left. Rows linked between the SELECT and the
      // DELETE are not deleted but do not stop the loop: the next SELECT no longer returns them.
      if (selected < batchSize) break;
    }
    this.logger.log(
      `photo sweep (before ${cutoff.toISOString()}): ${result.photos} photos, ${result.objects} objects, ${result.storageFailures} storage failures`,
    );
    return result;
  }

  /** The rows of `ids` that nothing links to, deleted (callers hold their locks). */
  private deleteUnreferenced(
    tx: Prisma.TransactionClient,
    ids: string[],
  ): Promise<DeletedPhoto[]> {
    return tx.$queryRaw<DeletedPhoto[]>`
      DELETE FROM "Photo" p
      WHERE p.id = ANY(${ids}::uuid[]) AND ${unreferencedSql('p')}
      RETURNING p.id, p.variants, p."incomingKey"`;
  }

  /** Best effort: one request per bucket; failures are logged with the keys, never thrown. */
  private async deleteObjects(
    photos: DeletedPhoto[],
  ): Promise<{ deleted: number; failures: number }> {
    const keys = { public: [] as string[], incoming: [] as string[] };
    for (const photo of photos) {
      const own = photoObjectKeys(photo);
      keys.public.push(...own.public);
      keys.incoming.push(...own.incoming);
    }
    let deleted = 0;
    let failures = 0;
    for (const bucket of ['public', 'incoming'] as const) {
      if (!keys[bucket].length) continue;
      try {
        await this.storage.deleteObjects(bucket, keys[bucket]);
        deleted += keys[bucket].length;
      } catch (err) {
        failures += 1;
        this.logger.error(
          `orphaned objects after deleting photos ${photos.map((p) => p.id).join(',')}: ${keys[bucket].join(',')} — ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    return { deleted, failures };
  }
}
