import {
  type MatchFoundInput,
  type MatchLostInput,
  type MatchResult,
} from '@patudos/shared';

/** An ACTIVE alert as matching sees it: the frozen snapshot + the last-seen point. */
export interface LostCandidate extends MatchLostInput {
  alertId: string;
  ownerId: string;
  animalName: string;
}

/** An OPEN found report as matching sees it (exact location). */
export interface FoundCandidate extends MatchFoundInput {
  foundReportId: string;
  reporterId: string;
}

/**
 * A way of pairing lost alerts with found reports (PLAN §4). v1 is rule based; an image
 * strategy (v2) registers next to it and writes `Match` rows with its own `id`.
 */
export interface MatchStrategy {
  /** Stored in `Match.strategy`. */
  readonly id: string;
  candidatesForAlert(alert: LostCandidate): Promise<FoundCandidate[]>;
  candidatesForFound(found: FoundCandidate): Promise<LostCandidate[]>;
  score(lost: MatchLostInput, found: MatchFoundInput): MatchResult | null;
}

/** Injection token of the `MatchStrategy[]` every run iterates. */
export const MATCH_STRATEGIES = Symbol('MATCH_STRATEGIES');

/** A pair that passed the strategy, with what persisting and notifying need. */
export interface ScoredPair {
  strategy: string;
  alertId: string;
  foundReportId: string;
  ownerId: string;
  reporterId: string;
  animalName: string;
  result: MatchResult;
}

/** Scores each pair with `strategy`, dropping the ones it rejects (null). */
export function scorePairs(
  strategy: MatchStrategy,
  pairs: { lost: LostCandidate; found: FoundCandidate }[],
): ScoredPair[] {
  return pairs.flatMap(({ lost, found }) => {
    const result = strategy.score(lost, found);
    if (!result) return [];
    return [
      {
        strategy: strategy.id,
        alertId: lost.alertId,
        foundReportId: found.foundReportId,
        ownerId: lost.ownerId,
        reporterId: found.reporterId,
        animalName: lost.animalName,
        result,
      },
    ];
  });
}
