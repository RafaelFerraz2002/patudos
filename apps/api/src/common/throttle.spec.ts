import { foundLimitFor, HealthThrottle, PlacesThrottle } from './throttle.js';

describe('foundLimitFor (FoundThrottle resolver, decision 72)', () => {
  const limits = { personal: 10, organization: 60 };

  it('gives verified organizations the organization limit', () => {
    expect(foundLimitFor({ verifiedOrg: true }, limits)).toBe(60);
  });

  it('gives everyone else the personal limit', () => {
    expect(foundLimitFor({ verifiedOrg: false }, limits)).toBe(10);
    expect(foundLimitFor(undefined, limits)).toBe(10);
  });
});

describe('PlacesThrottle', () => {
  const read = (target: object, key: string) =>
    Reflect.getMetadata(`THROTTLER:${key}default`, target) as unknown;

  it('reads THROTTLE_PLACES_LIMIT per minute, 30 by default', () => {
    const previous = process.env.THROTTLE_PLACES_LIMIT;
    try {
      delete process.env.THROTTLE_PLACES_LIMIT;
      @PlacesThrottle()
      class Defaulted {}
      expect(read(Defaulted, 'LIMIT')).toBe(30);
      expect(read(Defaulted, 'TTL')).toBe(60_000);

      process.env.THROTTLE_PLACES_LIMIT = '7';
      @PlacesThrottle()
      class FromEnv {}
      expect(read(FromEnv, 'LIMIT')).toBe(7);
    } finally {
      if (previous === undefined) delete process.env.THROTTLE_PLACES_LIMIT;
      else process.env.THROTTLE_PLACES_LIMIT = previous;
    }
  });
});

describe('HealthThrottle', () => {
  const read = (target: object, key: string) =>
    Reflect.getMetadata(`THROTTLER:${key}default`, target) as unknown;

  it('reads THROTTLE_HEALTH_LIMIT per minute, 30 by default', () => {
    const previous = process.env.THROTTLE_HEALTH_LIMIT;
    try {
      delete process.env.THROTTLE_HEALTH_LIMIT;
      @HealthThrottle()
      class Defaulted {}
      expect(read(Defaulted, 'LIMIT')).toBe(30);
      expect(read(Defaulted, 'TTL')).toBe(60_000);

      process.env.THROTTLE_HEALTH_LIMIT = '4';
      @HealthThrottle()
      class FromEnv {}
      expect(read(FromEnv, 'LIMIT')).toBe(4);
    } finally {
      if (previous === undefined) delete process.env.THROTTLE_HEALTH_LIMIT;
      else process.env.THROTTLE_HEALTH_LIMIT = previous;
    }
  });
});
