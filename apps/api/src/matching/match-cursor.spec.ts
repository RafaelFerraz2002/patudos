import {
  decodeMatchCursor,
  encodeMatchCursor,
  matchCursorWhere,
} from './match-cursor.js';

const key = {
  score: 87,
  createdAt: new Date('2026-10-28T10:00:00.000Z'),
  id: '77777777-7777-4777-8777-777777777777',
};

describe('match cursor', () => {
  it('round-trips (score, createdAt, id)', () => {
    expect(decodeMatchCursor(encodeMatchCursor(key))).toEqual(key);
    expect(decodeMatchCursor(undefined)).toBeNull();
  });

  it('rejects malformed cursors with 400 INVALID_CURSOR', () => {
    const bad = (raw: string) => Buffer.from(raw).toString('base64url');
    for (const raw of [
      'x|2026-10-28T10:00:00.000Z|77777777-7777-4777-8777-777777777777',
      '87|nope|77777777-7777-4777-8777-777777777777',
      '87|2026-10-28T10:00:00.000Z|not-an-id',
      `87|2026-10-28T10:00:00.000Z|${'-'.repeat(36)}`,
      '2026-10-28T10:00:00.000Z|77777777-7777-4777-8777-777777777777',
    ])
      expect(() => decodeMatchCursor(bad(raw))).toThrow('Malformed cursor');
  });

  it('selects lower scores, then older rows of the same score, then lower ids', () => {
    expect(matchCursorWhere(key)).toEqual({
      OR: [
        { score: { lt: 87 } },
        { score: 87, createdAt: { lt: key.createdAt } },
        { score: 87, createdAt: key.createdAt, id: { lt: key.id } },
      ],
    });
    expect(matchCursorWhere(null)).toEqual({});
  });
});
