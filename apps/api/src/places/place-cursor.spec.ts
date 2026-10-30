import { AppError } from '../common/errors/app-error.js';
import { decodePlaceCursor, encodePlaceCursor } from './place-cursor.js';

const ID = '7d8f3c1e-2b4a-4c6d-8e9f-0a1b2c3d4e5f';

describe('place cursor (distance ASC, source ASC, id ASC)', () => {
  it('round-trips the exact distance, the source and the id', () => {
    for (const distanceM of [0, 1234.5678901234567, 49_999.99999, 1e-7]) {
      for (const source of ['OSM', 'ORG'] as const) {
        const key = { distanceM, source, id: ID };
        expect(decodePlaceCursor(encodePlaceCursor(key))).toEqual(key);
      }
    }
  });

  it('is opaque base64url', () => {
    expect(encodePlaceCursor({ distanceM: 10, source: 'OSM', id: ID })).toMatch(
      /^[A-Za-z0-9_-]+$/,
    );
  });

  it('absent → null; malformed or an unknown source → 400 INVALID_CURSOR', () => {
    expect(decodePlaceCursor(undefined)).toBeNull();
    const bad = (raw: string) => Buffer.from(raw).toString('base64url');
    for (const cursor of [
      bad('abc'),
      bad(`10|${ID}`),
      bad(`x|OSM|${ID}`),
      bad(`-1|OSM|${ID}`),
      bad(`Infinity|OSM|${ID}`),
      bad(`10|ZOO|${ID}`),
      bad(`10|osm|${ID}`),
      bad('10|OSM|not-a-uuid'),
      bad(`10|OSM|${'-'.repeat(36)}`),
      bad(`10|OSM|${'0'.repeat(34)}ab`),
      bad(`10|OSM|${ID.replace(/-/g, '0')}`),
      bad(`10|OSM|${ID}|extra`),
      'bm9wZQ',
    ]) {
      let caught: unknown;
      try {
        decodePlaceCursor(cursor);
      } catch (err) {
        caught = err;
      }
      expect(caught, cursor).toBeInstanceOf(AppError);
      expect((caught as AppError).code).toBe('INVALID_CURSOR');
      expect((caught as AppError).getStatus()).toBe(400);
    }
  });
});
