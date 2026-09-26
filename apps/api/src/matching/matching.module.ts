import { Module } from '@nestjs/common';
import { MATCH_STRATEGIES, type MatchStrategy } from './match-strategy.js';
import { MatchingGeoRepository } from './matching.geo.repository.js';
import { MatchingService } from './matching.service.js';
import { RulesV1Strategy } from './rules-v1.strategy.js';

/**
 * Matching engine: strategies + MatchingService. Depends only on the global Prisma,
 * notifications and blocks modules, so alerts and found reports can both import it
 * without a cycle. A new strategy (image-v2) is added to the MATCH_STRATEGIES factory.
 */
@Module({
  providers: [
    MatchingGeoRepository,
    RulesV1Strategy,
    {
      provide: MATCH_STRATEGIES,
      useFactory: (rules: RulesV1Strategy): MatchStrategy[] => [rules],
      inject: [RulesV1Strategy],
    },
    MatchingService,
  ],
  exports: [MatchingService],
})
export class MatchingModule {}
