import { cursorWhere, decodeCursor, encodeCursor, toPage } from './cursor.js';

const id = '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b';

describe('cursor pagination', () => {
  it('round-trips a key through an opaque cursor', () => {
    const key = { createdAt: new Date('2026-09-26T10:00:00.123Z'), id };
    expect(decodeCursor(encodeCursor(key))).toEqual(key);
  });

  it('rejects malformed cursors', () => {
    expect(() => decodeCursor('nope')).toThrow(/cursor/i);
    expect(() =>
      decodeCursor(Buffer.from('2026-01-01|not-a-uuid').toString('base64url')),
    ).toThrow();
    for (const badId of ['-'.repeat(36), `${'0'.repeat(34)}ab`]) {
      expect(() =>
        decodeCursor(Buffer.from(`2026-01-01|${badId}`).toString('base64url')),
      ).toThrow(/cursor/i);
    }
  });

  it('builds a keyset where clause', () => {
    const key = { createdAt: new Date('2026-09-26T10:00:00Z'), id };
    expect(cursorWhere(null)).toEqual({});
    expect(cursorWhere(key)).toEqual({
      OR: [
        { createdAt: { lt: key.createdAt } },
        { createdAt: key.createdAt, id: { lt: id } },
      ],
    });
  });

  it('trims the extra row and emits a cursor only when there is more', () => {
    const rows = [1, 2, 3].map((n) => ({
      createdAt: new Date(n * 1000),
      id,
      n,
    }));
    const full = toPage(rows, 2, (r) => r.n);
    expect(full.items).toEqual([1, 2]);
    expect(full.nextCursor).toBe(encodeCursor(rows[1]!));
    const last = toPage(rows.slice(0, 2), 2, (r) => r.n);
    expect(last.nextCursor).toBeNull();
  });
});
