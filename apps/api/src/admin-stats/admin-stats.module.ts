import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../common/clock.js';
import { AdminStatsController } from './admin-stats.controller.js';
import { AdminStatsRepository } from './admin-stats.repository.js';
import { AdminStatsService } from './admin-stats.service.js';

/**
 * Admin statistics (item 5, decision 192): `GET /admin/stats`, counts only, one parameterised
 * query. Never per-user rows, never a third-party analytics SDK.
 */
@Module({
  controllers: [AdminStatsController],
  providers: [
    AdminStatsService,
    AdminStatsRepository,
    { provide: CLOCK, useValue: systemClock },
  ],
})
export class AdminStatsModule {}
