import { Module } from '@nestjs/common';
import { AnimalsModule } from '../animals/animals.module.js';
import { CLOCK, systemClock } from '../common/clock.js';
import { HealthBookletController } from './health-booklet.controller.js';
import { HealthBookletRepository } from './health-booklet.repository.js';
import { HealthBookletService } from './health-booklet.service.js';
import { HealthRemindersCron } from './health-reminders.cron.js';
import { HealthRemindersService } from './health-reminders.service.js';
import { MyHealthController } from './my-health.controller.js';

/**
 * Health booklet ("Saúde", item 4): owner-only entries per animal and the daily reminders.
 * Not `health` — that module is the GET /health probe (decision 142).
 */
@Module({
  imports: [AnimalsModule],
  controllers: [HealthBookletController, MyHealthController],
  providers: [
    HealthBookletService,
    HealthBookletRepository,
    HealthRemindersService,
    HealthRemindersCron,
    { provide: CLOCK, useValue: systemClock },
  ],
})
export class HealthBookletModule {}
