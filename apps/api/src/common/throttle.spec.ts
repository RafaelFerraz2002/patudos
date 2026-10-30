import { foundLimitFor } from './throttle.js';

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
