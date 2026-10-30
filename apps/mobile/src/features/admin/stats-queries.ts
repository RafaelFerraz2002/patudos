import { addDaysIso, lisbonTodayIso, localTodayIso, type StatsPreset } from '@patudos/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { adminApi, type AdminStatsParams } from '@/api/admin';

export const statsKeys = {
  range: (days: StatsPreset) => ['admin', 'stats', days] as const,
};

/** Lisbon's day, or null when the engine cannot tell (Hermes does not guarantee `timeZone`). */
function lisbonTodayOrNull(now: Date): string | null {
  try {
    const iso = lisbonTodayIso(now);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
  } catch {
    return null;
  }
}

/**
 * The `days` calendar days ending today: the later of the phone's day (decision 152) and
 * Lisbon's, so a phone behind Lisbon (Azores, abroad) near midnight does not drop Lisbon's
 * first hours (decision 228). The API tolerates "today" one day ahead of Lisbon (decision 193).
 */
export function statsRange(days: StatsPreset, now = new Date()): AdminStatsParams {
  const local = localTodayIso(now);
  const lisbon = lisbonTodayOrNull(now);
  const to = lisbon && lisbon > local ? lisbon : local;
  return { from: addDaysIso(to, -(days - 1)), to };
}

/** `GET /admin/stats` for the last 7 / 30 / 90 days (only ADMIN screens call it). */
export function useAdminStats(days: StatsPreset) {
  return useQuery({
    queryKey: statsKeys.range(days),
    queryFn: () => adminApi.stats(statsRange(days)),
    // Switching chips keeps the cards (dimmed) instead of a full-screen spinner.
    placeholderData: keepPreviousData,
  });
}
