import { relativeTime } from './relative-time';

const now = Date.parse('2026-09-26T12:00:00.000Z');

describe('relativeTime', () => {
  it('rounds down to the coarsest unit', () => {
    expect(relativeTime('2026-09-26T11:59:30.000Z', now)).toEqual({
      key: 'moderation.time.justNow',
      count: 0,
    });
    expect(relativeTime('2026-09-26T11:15:00.000Z', now)).toEqual({
      key: 'moderation.time.minutes',
      count: 45,
    });
    expect(relativeTime('2026-09-26T08:30:00.000Z', now)).toEqual({
      key: 'moderation.time.hours',
      count: 3,
    });
    expect(relativeTime('2026-09-20T12:00:00.000Z', now)).toEqual({
      key: 'moderation.time.days',
      count: 6,
    });
  });

  it('treats future or invalid dates as "just now"', () => {
    expect(relativeTime('2026-09-27T12:00:00.000Z', now).key).toBe('moderation.time.justNow');
    expect(relativeTime('not-a-date', now).key).toBe('moderation.time.justNow');
  });
});
