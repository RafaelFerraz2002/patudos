import { type ConfigService } from '@nestjs/config';
import { type Clock } from '../common/clock.js';
import { type Env } from '../config/env.js';
import { PhotoCleanupCron } from './photo-cleanup.cron.js';
import { type PhotoCleanupService } from './photo-cleanup.service.js';

const fixedClock = (iso: string): Clock => ({ now: () => new Date(iso) });
const config = (enabled: boolean) =>
  ({ get: () => enabled }) as unknown as ConfigService<Env, true>;

describe('PhotoCleanupCron', () => {
  it('runs daily at 04:00 Lisbon time', () => {
    const options = Reflect.getMetadata(
      'SCHEDULE_CRON_OPTIONS',
      PhotoCleanupCron.prototype.run,
    ) as Record<string, unknown>;
    expect(options).toMatchObject({
      cronTime: '0 4 * * *',
      name: 'photo-cleanup',
      timeZone: 'Europe/Lisbon',
    });
  });

  it('sweeps with the injected clock', async () => {
    const sweep = vi.fn(async () => ({
      photos: 0,
      objects: 0,
      storageFailures: 0,
    }));
    const cron = new PhotoCleanupCron(
      { sweep } as unknown as PhotoCleanupService,
      fixedClock('2026-11-10T04:00:00Z'),
      config(true),
    );
    await cron.run();
    expect(sweep).toHaveBeenCalledWith(new Date('2026-11-10T04:00:00Z'));
  });

  it('does nothing with PHOTO_CLEANUP_CRON_ENABLED=false', async () => {
    const sweep = vi.fn();
    const cron = new PhotoCleanupCron(
      { sweep } as unknown as PhotoCleanupService,
      fixedClock('2026-11-10T04:00:00Z'),
      config(false),
    );
    await cron.run();
    expect(sweep).not.toHaveBeenCalled();
  });
});
