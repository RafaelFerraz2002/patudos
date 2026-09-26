export interface RelativeTime {
  /** i18n key under `moderation.time` (plural forms resolved by i18next via `count`). */
  key:
    | 'moderation.time.justNow'
    | 'moderation.time.minutes'
    | 'moderation.time.hours'
    | 'moderation.time.days';
  count: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Coarse "há X minutos/horas/dias" for list rows. Future dates read as "agora mesmo". */
export function relativeTime(iso: string, now: number = Date.now()): RelativeTime {
  const elapsed = now - new Date(iso).getTime();
  if (!Number.isFinite(elapsed) || elapsed < MINUTE)
    return { key: 'moderation.time.justNow', count: 0 };
  if (elapsed < HOUR)
    return { key: 'moderation.time.minutes', count: Math.floor(elapsed / MINUTE) };
  if (elapsed < DAY) return { key: 'moderation.time.hours', count: Math.floor(elapsed / HOUR) };
  return { key: 'moderation.time.days', count: Math.floor(elapsed / DAY) };
}
