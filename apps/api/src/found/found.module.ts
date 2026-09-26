import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { MatchesController } from '../matching/matches.controller.js';
import { MatchesQueryService } from '../matching/matches-query.service.js';
import { MatchingModule } from '../matching/matching.module.js';
import { UsersModule } from '../users/users.module.js';
import { FoundController } from './found.controller.js';
import { FoundGeoRepository } from './found.geo.repository.js';
import { FoundService } from './found.service.js';
import { MyFoundController } from './my-found.controller.js';

/** Found reports plus the match lists of both sides (needs alerts and found reports). */
@Module({
  imports: [UsersModule, AlertsModule, MatchingModule],
  controllers: [FoundController, MyFoundController, MatchesController],
  providers: [FoundService, FoundGeoRepository, MatchesQueryService],
  exports: [FoundService, FoundGeoRepository, MatchesQueryService],
})
export class FoundModule {}
