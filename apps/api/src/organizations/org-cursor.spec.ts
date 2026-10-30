import { decodeOrgCursor, encodeOrgCursor } from './org-cursor.js';

const ID = '7d8f3c1e-2b4a-4c6d-8e9f-0a1b2c3d4e5f';

describe('org cursor (distance ASC, id ASC)', () => {
  it('round-trips the exact distance and id', () => {
    for (const distanceM of [0, 1234.5678901234567, 49_999.99999]) {
      expect(decodeOrgCursor(encodeOrgCursor({ distanceM, id: ID }))).toEqual({
        distanceM,
        id: ID,
      });
    }
  });

  it('is opaque base64url', () => {
    expect(encodeOrgCursor({ distanceM: 10, id: ID })).toMatch(
      /^[A-Za-z0-9_-]+$/,
    );
  });

  it('absent → null; malformed → 400 INVALID_CURSOR', () => {
    expect(decodeOrgCursor(undefined)).toBeNull();
    const bad = (raw: string) => Buffer.from(raw).toString('base64url');
    for (const cursor of [
      bad('abc'),
      bad(`x|${ID}`),
      bad(`-1|${ID}`),
      bad('10|not-a-uuid'),
      bad(`10|${'-'.repeat(36)}`),
      bad(`10|${'0'.repeat(34)}ab`),
      bad(`10|${ID}|extra`),
      bad(`Infinity|${ID}`),
    ]) {
      expect(() => decodeOrgCursor(cursor)).toThrow(
        expect.objectContaining({ code: 'INVALID_CURSOR' }),
      );
    }
  });
});
