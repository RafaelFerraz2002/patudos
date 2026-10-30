import { relativeTime, type Translate } from '@/features/posts/time';

const DAY = 86_400_000;

/**
 * "há 30 dias · 26/09, 02:13" — how long ago (always relative, also after a week) and the exact
 * day and time once, instead of "26 de setembro · 26/09/2026, 02:13" (DES-16).
 */
export function formatLastSeen(iso: string, now: Date, locale: string, t: Translate): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const rel = relativeTime(date, now);
  const ago =
    rel.kind === 'now'
      ? t('social.time.now')
      : rel.kind === 'minutes'
        ? t('social.time.minutes', { count: rel.count })
        : rel.kind === 'hours'
          ? t('social.time.hours', { count: rel.count })
          : t('social.time.days', {
              count: Math.floor((now.getTime() - date.getTime()) / DAY),
            });
  const sameYear = date.getFullYear() === now.getFullYear();
  let exact: string;
  try {
    exact = new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      ...(sameYear ? {} : { year: 'numeric' }),
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    exact = date.toISOString().slice(0, 16).replace('T', ' ');
  }
  return `${ago} · ${exact}`;
}
