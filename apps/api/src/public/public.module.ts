import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { PublicAlertsController } from './public-alerts.controller.js';
import { PublicService } from './public.service.js';

/** Anonymous endpoints for the public web pages (`/v1/public/*`). */
@Module({
  imports: [AlertsModule],
  controllers: [PublicAlertsController],
  providers: [PublicService],
})
export class PublicModule {}
