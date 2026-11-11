import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { CLOCK, type Clock } from '../common/clock.js';
import { type Env } from '../config/env.js';
import { PhotoCleanupService } from './photo-cleanup.service.js';

/**
 * Daily at 04:00 in Lisbon (quiet hours): deletes the photos nothing has linked to for a
 * week. Off with PHOTO_CLEANUP_CRON_ENABLED=false (the e2e suite calls sweep directly).
 */
@Injectable()
export class PhotoCleanupCron {
  private readonly enabled: boolean;

  constructor(
    private readonly cleanup: PhotoCleanupService,
    @Inject(CLOCK) private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = config.get('PHOTO_CLEANUP_CRON_ENABLED', { infer: true });
  }

  @Cron('0 4 * * *', { name: 'photo-cleanup', timeZone: 'Europe/Lisbon' })
  async run(): Promise<void> {
    if (!this.enabled) return;
    await this.cleanup.sweep(this.clock.now());
  }
}
