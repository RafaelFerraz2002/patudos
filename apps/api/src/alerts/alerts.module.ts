import { Module } from '@nestjs/common';
import { PdfModule } from '../pdf/pdf.module.js';
import { MATCHING_HOOK, type MatchingHook } from '../matching/matching-hook.js';
import { PostsModule } from '../posts/posts.module.js';
import { UsersModule } from '../users/users.module.js';
import { AlertsController } from './alerts.controller.js';
import { AlertsGeoRepository } from './alerts.geo.repository.js';
import { AlertsService } from './alerts.service.js';
import { MyAlertsController } from './my-alerts.controller.js';
import { SightingsController } from './sightings.controller.js';
import { SightingsService } from './sightings.service.js';

/** Until matching exists (Task 5 overrides MATCHING_HOOK), creating an alert matches nothing. */
const noopMatchingHook: MatchingHook = { runForAlert: async () => undefined };

/** Lost alerts, sightings and the printable poster. */
@Module({
  imports: [UsersModule, PostsModule, PdfModule],
  controllers: [AlertsController, MyAlertsController, SightingsController],
  providers: [
    AlertsService,
    SightingsService,
    AlertsGeoRepository,
    { provide: MATCHING_HOOK, useValue: noopMatchingHook },
  ],
  exports: [AlertsService, SightingsService, AlertsGeoRepository],
})
export class AlertsModule {}
