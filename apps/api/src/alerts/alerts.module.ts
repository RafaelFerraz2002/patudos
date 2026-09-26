import { Module } from '@nestjs/common';
import { PdfModule } from '../pdf/pdf.module.js';
import { MATCHING_HOOK } from '../matching/matching-hook.js';
import { MatchingModule } from '../matching/matching.module.js';
import { MatchingService } from '../matching/matching.service.js';
import { PostsModule } from '../posts/posts.module.js';
import { UsersModule } from '../users/users.module.js';
import { AlertsController } from './alerts.controller.js';
import { AlertsGeoRepository } from './alerts.geo.repository.js';
import { AlertsService } from './alerts.service.js';
import { MyAlertsController } from './my-alerts.controller.js';
import { SightingsController } from './sightings.controller.js';
import { SightingsService } from './sightings.service.js';

/** Lost alerts, sightings and the printable poster. */
@Module({
  imports: [UsersModule, PostsModule, PdfModule, MatchingModule],
  controllers: [AlertsController, MyAlertsController, SightingsController],
  providers: [
    AlertsService,
    SightingsService,
    AlertsGeoRepository,
    // New alerts are matched after the response (AlertsService → MATCHING_HOOK).
    { provide: MATCHING_HOOK, useExisting: MatchingService },
  ],
  exports: [AlertsService, SightingsService, AlertsGeoRepository],
})
export class AlertsModule {}
