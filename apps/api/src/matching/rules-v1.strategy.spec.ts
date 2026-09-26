import { MATCH_STRATEGY_RULES_V1, scoreMatch } from '@patudos/shared';
import {
  type FoundCandidate,
  type LostCandidate,
  scorePairs,
} from './match-strategy.js';
import { type MatchingGeoRepository } from './matching.geo.repository.js';
import { RulesV1Strategy } from './rules-v1.strategy.js';

const now = new Date('2026-09-26T12:00:00.000Z');

const lost: LostCandidate = {
  alertId: 'a1',
  ownerId: 'u1',
  animalName: 'Bolinhas',
  species: 'DOG',
  size: 'MEDIUM',
  colors: ['BLACK', 'WHITE'],
  sex: 'MALE',
  lastSeenAt: new Date(now.getTime() - 2 * 3_600_000),
  lastSeenLocation: { lat: 41.1579, lng: -8.6291 },
};

const found: FoundCandidate = {
  foundReportId: 'f1',
  reporterId: 'u2',
  species: 'DOG',
  size: 'MEDIUM',
  colors: ['BLACK', 'WHITE'],
  sex: 'MALE',
  foundAt: now,
  location: { lat: 41.1669, lng: -8.6291 },
};

function makeStrategy() {
  const geo = {
    candidatesForAlert: vi.fn(async () => [found]),
    candidatesForFound: vi.fn(async () => [lost]),
  };
  const strategy = new RulesV1Strategy(geo as unknown as MatchingGeoRepository);
  return { geo, strategy };
}

describe('RulesV1Strategy', () => {
  it('is identified as rules-v1', () => {
    expect(makeStrategy().strategy.id).toBe(MATCH_STRATEGY_RULES_V1);
  });

  it('asks the geo repository for found reports around the last-seen point', async () => {
    const { geo, strategy } = makeStrategy();
    await expect(strategy.candidatesForAlert(lost)).resolves.toEqual([found]);
    expect(geo.candidatesForAlert).toHaveBeenCalledWith({
      species: 'DOG',
      point: lost.lastSeenLocation,
      lastSeenAt: lost.lastSeenAt,
    });
  });

  it('asks the geo repository for alerts around the found point', async () => {
    const { geo, strategy } = makeStrategy();
    await expect(strategy.candidatesForFound(found)).resolves.toEqual([lost]);
    expect(geo.candidatesForFound).toHaveBeenCalledWith({
      species: 'DOG',
      point: found.location,
      foundAt: found.foundAt,
    });
  });

  it('scores candidates with the shared pure rules, ignoring the id fields', () => {
    const { strategy } = makeStrategy();
    const result = strategy.score(lost, found);
    expect(result).toEqual(
      scoreMatch(
        {
          species: 'DOG',
          size: 'MEDIUM',
          colors: ['BLACK', 'WHITE'],
          sex: 'MALE',
          lastSeenAt: lost.lastSeenAt,
          lastSeenLocation: lost.lastSeenLocation,
        },
        {
          species: 'DOG',
          size: 'MEDIUM',
          colors: ['BLACK', 'WHITE'],
          sex: 'MALE',
          foundAt: found.foundAt,
          location: found.location,
        },
      ),
    );
    expect(result!.score).toBeGreaterThanOrEqual(90);
  });

  it('returns null when a hard filter fails', () => {
    const { strategy } = makeStrategy();
    expect(strategy.score(lost, { ...found, species: 'CAT' })).toBeNull();
    expect(strategy.score(lost, { ...found, sex: 'FEMALE' })).toBeNull();
  });
});

describe('scorePairs', () => {
  it('keeps the scored pairs and drops the candidates scoring null', () => {
    const { strategy } = makeStrategy();
    const cat: FoundCandidate = {
      ...found,
      foundReportId: 'f2',
      species: 'CAT',
    };
    const pairs = scorePairs(strategy, [
      { lost, found },
      { lost, found: cat },
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({
      alertId: 'a1',
      foundReportId: 'f1',
      strategy: MATCH_STRATEGY_RULES_V1,
      ownerId: 'u1',
      reporterId: 'u2',
      animalName: 'Bolinhas',
    });
    expect(pairs[0]!.result.reasons.map((r) => r.code)).toContain(
      'SAME_SPECIES',
    );
  });
});
