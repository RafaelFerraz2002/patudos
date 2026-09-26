import { formatDistanceKm, formatRelativeTime, relativeTime, type Translate } from './time';

const NOW = new Date('2026-09-25T12:00:00Z');

/** Mimics i18next for the `social.time.*` / `social.post.distance` keys, with `_one/_other` plurals. */
const pt: Record<string, string> = {
  'social.time.now': 'agora',
  'social.time.minutes': 'há {{count}} min',
  'social.time.hours': 'há {{count}} h',
  'social.time.days_one': 'há {{count}} dia',
  'social.time.days_other': 'há {{count}} dias',
  'social.post.distance': '≈ {{km}} km',
};
const t: Translate = (key, options = {}) => {
  const count = options.count;
  const plural = typeof count === 'number' ? `${key}_${count === 1 ? 'one' : 'other'}` : null;
  const template = (plural && pt[plural]) ?? pt[key] ?? key;
  return template.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options[name]));
};

const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe('relativeTime', () => {
  it('buckets by minute, hour, day and then date', () => {
    expect(relativeTime(ago(10_000), NOW)).toEqual({ kind: 'now' });
    expect(relativeTime(ago(5 * 60_000), NOW)).toEqual({ kind: 'minutes', count: 5 });
    expect(relativeTime(ago(3 * 3_600_000), NOW)).toEqual({ kind: 'hours', count: 3 });
    expect(relativeTime(ago(2 * 86_400_000), NOW)).toEqual({ kind: 'days', count: 2 });
    expect(relativeTime(ago(7 * 86_400_000), NOW)).toEqual({ kind: 'date' });
  });

  it('treats future timestamps (clock skew) as now', () => {
    expect(relativeTime(new Date(NOW.getTime() + 60_000), NOW)).toEqual({ kind: 'now' });
  });
});

describe('formatRelativeTime', () => {
  it('formats the pt-PT strings', () => {
    expect(formatRelativeTime(ago(30_000), NOW, 'pt-PT', t)).toBe('agora');
    expect(formatRelativeTime(ago(5 * 60_000), NOW, 'pt-PT', t)).toBe('há 5 min');
    expect(formatRelativeTime(ago(3 * 3_600_000), NOW, 'pt-PT', t)).toBe('há 3 h');
    expect(formatRelativeTime(ago(86_400_000), NOW, 'pt-PT', t)).toBe('há 1 dia');
    expect(formatRelativeTime(ago(2 * 86_400_000), NOW, 'pt-PT', t)).toBe('há 2 dias');
  });

  it('falls back to the date after a week (year only when different)', () => {
    const sameYear = formatRelativeTime('2026-09-12T10:00:00Z', NOW, 'pt-PT', t);
    expect(sameYear).toContain('12');
    expect(sameYear).toContain('setembro');
    expect(sameYear).not.toContain('2026');
    const otherYear = formatRelativeTime('2025-03-02T10:00:00Z', NOW, 'pt-PT', t);
    expect(otherYear).toContain('2025');
  });

  it('accepts ISO strings and ignores garbage', () => {
    expect(formatRelativeTime(ago(60_000).toISOString(), NOW, 'pt-PT', t)).toBe('há 1 min');
    expect(formatRelativeTime('nope', NOW, 'pt-PT', t)).toBe('');
  });
});

describe('formatDistanceKm', () => {
  it('uses the locale decimal separator and one decimal at most', () => {
    expect(formatDistanceKm(1.24, 'pt-PT', t)).toBe('≈ 1,2 km');
    expect(formatDistanceKm(1.24, 'en', t)).toBe('≈ 1.2 km');
    expect(formatDistanceKm(10, 'pt-PT', t)).toBe('≈ 10 km');
    expect(formatDistanceKm(-0.01, 'pt-PT', t)).toBe('≈ 0 km');
  });
});
