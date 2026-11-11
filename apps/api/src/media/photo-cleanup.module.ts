import { Global, Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../common/clock.js';
import { PhotoCleanupCron } from './photo-cleanup.cron.js';
import { PhotoCleanupService } from './photo-cleanup.service.js';

/**
 * Deletes the photos no content links to any more (now and in a daily sweep). Global: the
 * content modules (posts, animals, users, organizations, moderation) all call it.
 */
@Global()
@Module({
  providers: [
    PhotoCleanupService,
    PhotoCleanupCron,
    { provide: CLOCK, useValue: systemClock },
  ],
  exports: [PhotoCleanupService],
})
export class PhotoCleanupModule {}
