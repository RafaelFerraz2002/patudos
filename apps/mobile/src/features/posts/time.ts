export type Translate = (key: string, options?: Record<string, unknown>) => string;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** After a week we show the date instead of "há N dias". */
const RELATIVE_LIMIT_DAYS = 7;

export type RelativeTime =
  | { kind: 'now' }
  | { kind: 'minutes'; count: number }
  | { kind: 'hours'; count: number }
  | { kind: 'days'; count: number }
  | { kind: 'date' };

/** Bucket of a past instant relative to `now`. Future dates (clock skew) count as "now". */
export function relativeTime(date: Date, now: Date): RelativeTime {
  const diff = now.getTime() - date.getTime();
  if (diff < MINUTE) return { kind: 'now' };
  if (diff < HOUR) return { kind: 'minutes', count: Math.floor(diff / MINUTE) };
  if (diff < DAY) return { kind: 'hours', count: Math.floor(diff / HOUR) };
  const days = Math.floor(diff / DAY);
  if (days < RELATIVE_LIMIT_DAYS) return { kind: 'days', count: days };
  return { kind: 'date' };
}

/** Short absolute date ("12 de setembro", plus the year when it is not the current one). */
export function formatShortDate(date: Date, now: Date, locale: string): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * "agora" / "há 5 min" / "há 3 h" / "há 2 dias", then the date. `t` resolves the
 * `social.time.*` keys so the strings live in the dictionaries, not here.
 */
export function formatRelativeTime(
  date: Date | string,
  now: Date,
  locale: string,
  t: Translate,
): string {
  const instant = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(instant.getTime())) return '';
  const rel = relativeTime(instant, now);
  switch (rel.kind) {
    case 'now':
      return t('social.time.now');
    case 'minutes':
      return t('social.time.minutes', { count: rel.count });
    case 'hours':
      return t('social.time.hours', { count: rel.count });
    case 'days':
      return t('social.time.days', { count: rel.count });
    case 'date':
      return formatShortDate(instant, now, locale);
  }
}

/**
 * "≈ 2 km". The nearby feed sends whole km, never below 1 (PLAN.md §8 decision 44); a decimal
 * value would still get at most one decimal with the locale separator, and never "-0".
 */
export function formatDistanceKm(km: number, locale: string, t: Translate): string {
  const value = Math.max(0, Math.round(km * 10) / 10);
  let text: string;
  try {
    text = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  } catch {
    text = String(value);
  }
  return t('social.post.distance', { km: text });
}
