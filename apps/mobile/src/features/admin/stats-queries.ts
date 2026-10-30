import { addDaysIso, localTodayIso, type StatsPreset } from '@patudos/shared';
import { useQuery } from '@tanstack/react-query';
import { adminApi, type AdminStatsParams } from '@/api/admin';

export const statsKeys = {
  range: (days: StatsPreset) => ['admin', 'stats', days] as const,
};

/**
 * The `days` calendar days ending today on the phone (decision 152); the API tolerates "today"
 * one day ahead of Lisbon (decision 193).
 */
export function statsRange(days: StatsPreset, now = new Date()): AdminStatsParams {
  const to = localTodayIso(now);
  return { from: addDaysIso(to, -(days - 1)), to };
}

/** `GET /admin/stats` for the last 7 / 30 / 90 days (only ADMIN screens call it). */
export function useAdminStats(days: StatsPreset) {
  return useQuery({
    queryKey: statsKeys.range(days),
    queryFn: () => adminApi.stats(statsRange(days)),
  });
}
