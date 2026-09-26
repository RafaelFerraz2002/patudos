import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AdminReportsController } from './admin-reports.controller.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

/** Reports and the admin review queue (blocks live in social/). TokenService comes from the global AuthModule. */
@Module({
  imports: [UsersModule],
  controllers: [ReportsController, AdminReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ModerationModule {}
