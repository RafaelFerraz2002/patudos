import { AppError } from '../common/errors/app-error.js';
import { decodeHealthCursor, encodeHealthCursor } from './health-cursor.js';

const id = '00000000-0000-4000-8000-000000000401';

describe('health cursor', () => {
  it('round-trips (day, id)', () => {
    const cursor = encodeHealthCursor({ day: '2026-11-06', id });
    expect(cursor).not.toContain('|');
    expect(decodeHealthCursor(cursor)).toEqual({ day: '2026-11-06', id });
  });

  it('absent → null; malformed → 400 INVALID_CURSOR', () => {
    expect(decodeHealthCursor(undefined)).toBeNull();
    const enc = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
    for (const bad of [
      'bm9wZQ',
      enc('2026-11-06'),
      enc(`2026-02-30|${id}`),
      enc(`06/11/2026|${id}`),
      enc('2026-11-06|not-a-uuid'),
      enc(`2026-11-06|${id}|extra`),
    ]) {
      let caught: unknown;
      try {
        decodeHealthCursor(bad);
      } catch (err) {
        caught = err;
      }
      expect(caught, bad).toBeInstanceOf(AppError);
      expect((caught as AppError).code).toBe('INVALID_CURSOR');
      expect((caught as AppError).getStatus()).toBe(400);
    }
  });
});
