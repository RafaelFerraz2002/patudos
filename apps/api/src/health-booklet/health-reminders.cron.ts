import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { lisbonTodayIso } from '@patudos/shared';
import { CLOCK, type Clock } from '../common/clock.js';
import { type Env } from '../config/env.js';
import { HealthRemindersService } from './health-reminders.service.js';

/**
 * Daily at 09:00 in Lisbon (the owner's morning, not the server's). Off with
 * HEALTH_REMINDERS_CRON_ENABLED=false (the e2e suite calls runForDay with fixed days).
 */
@Injectable()
export class HealthRemindersCron {
  private readonly enabled: boolean;

  constructor(
    private readonly reminders: HealthRemindersService,
    @Inject(CLOCK) private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = config.get('HEALTH_REMINDERS_CRON_ENABLED', { infer: true });
  }

  @Cron('0 9 * * *', { name: 'health-reminders', timeZone: 'Europe/Lisbon' })
  async run(): Promise<void> {
    if (!this.enabled) return;
    await this.reminders.runForDay(lisbonTodayIso(this.clock.now()));
  }
}
