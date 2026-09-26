import { Injectable } from '@nestjs/common';
import {
  MATCH_STRATEGY_RULES_V1,
  type MatchFoundInput,
  type MatchLostInput,
  type MatchResult,
  scoreMatch,
} from '@patudos/shared';
import {
  type FoundCandidate,
  type LostCandidate,
  type MatchStrategy,
} from './match-strategy.js';
import { MatchingGeoRepository } from './matching.geo.repository.js';

/** Rules-based matching (PLAN §4): candidates from PostGIS, scoring by the shared pure rules. */
@Injectable()
export class RulesV1Strategy implements MatchStrategy {
  readonly id = MATCH_STRATEGY_RULES_V1;

  constructor(private readonly geo: MatchingGeoRepository) {}

  candidatesForAlert(alert: LostCandidate): Promise<FoundCandidate[]> {
    return this.geo.candidatesForAlert({
      species: alert.species,
      point: alert.lastSeenLocation,
      lastSeenAt: alert.lastSeenAt,
    });
  }

  candidatesForFound(found: FoundCandidate): Promise<LostCandidate[]> {
    return this.geo.candidatesForFound({
      species: found.species,
      point: found.location,
      foundAt: found.foundAt,
    });
  }

  /** Only the matching attributes reach the pure rules (ids and names are dropped). */
  score(lost: MatchLostInput, found: MatchFoundInput): MatchResult | null {
    return scoreMatch(
      {
        species: lost.species,
        size: lost.size,
        colors: lost.colors,
        sex: lost.sex,
        lastSeenAt: lost.lastSeenAt,
        lastSeenLocation: lost.lastSeenLocation,
      },
      {
        species: found.species,
        size: found.size,
        colors: found.colors,
        sex: found.sex,
        foundAt: found.foundAt,
        location: found.location,
      },
    );
  }
}
