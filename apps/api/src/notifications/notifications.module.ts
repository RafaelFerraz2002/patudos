import { Global, Module } from '@nestjs/common';
import { AlertZoneController } from './alert-zone.controller.js';
import { AlertZoneGeoRepository } from './alert-zone.geo.repository.js';
import { AlertZoneService } from './alert-zone.service.js';
import { DevicesController } from './devices.controller.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { PushReceiptsCron } from './push-receipts.cron.js';
import { PushService } from './push.service.js';

/** Global so alerts, found reports and chat can notify users without importing anything. */
@Global()
@Module({
  controllers: [
    DevicesController,
    AlertZoneController,
    NotificationsController,
  ],
  providers: [
    NotificationsService,
    PushService,
    PushReceiptsCron,
    AlertZoneService,
    AlertZoneGeoRepository,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
