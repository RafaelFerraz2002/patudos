import { type ConfigService } from '@nestjs/config';
import { type Clock } from '../common/clock.js';
import { type Env } from '../config/env.js';
import { HealthRemindersCron } from './health-reminders.cron.js';
import { type HealthRemindersService } from './health-reminders.service.js';

const fixedClock = (iso: string): Clock => ({ now: () => new Date(iso) });
const config = (enabled: boolean) =>
  ({ get: () => enabled }) as unknown as ConfigService<Env, true>;

describe('HealthRemindersCron', () => {
  it('runs daily at 09:00 Lisbon time', () => {
    const options = Reflect.getMetadata(
      'SCHEDULE_CRON_OPTIONS',
      HealthRemindersCron.prototype.run,
    ) as Record<string, unknown>;
    expect(options).toMatchObject({
      cronTime: '0 9 * * *',
      name: 'health-reminders',
      timeZone: 'Europe/Lisbon',
    });
  });

  it("runs for Lisbon's day from the injected clock", async () => {
    const runForDay = vi.fn(async () => ({
      animals: 0,
      notifications: 0,
      pushed: 0,
      skippedLogged: 0,
    }));
    const cron = new HealthRemindersCron(
      { runForDay } as unknown as HealthRemindersService,
      fixedClock('2026-10-24T23:30:00Z'),
      config(true),
    );
    await cron.run();
    expect(runForDay).toHaveBeenCalledWith('2026-10-25');
  });

  it('does nothing with HEALTH_REMINDERS_CRON_ENABLED=false', async () => {
    const runForDay = vi.fn();
    const cron = new HealthRemindersCron(
      { runForDay } as unknown as HealthRemindersService,
      fixedClock('2026-10-24T23:30:00Z'),
      config(false),
    );
    await cron.run();
    expect(runForDay).not.toHaveBeenCalled();
  });
});
