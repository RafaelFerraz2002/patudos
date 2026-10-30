import { type Ionicons } from '@expo/vector-icons';
import {
  daysBetweenIso,
  type HealthDueStatus,
  dueStatus,
  type HealthEntry,
  type HealthEntryType,
} from '@patudos/shared';
import { formatWeight } from '@/lib/format';

export type Translate = (key: string, options?: Record<string, unknown>) => string;

export const HEALTH_TYPE_ICON: Record<HealthEntryType, keyof typeof Ionicons.glyphMap> = {
  VACCINE: 'eyedrop-outline',
  DEWORMING_INTERNAL: 'bug-outline',
  DEWORMING_EXTERNAL: 'water-outline',
  VET_VISIT: 'medkit-outline',
  MEDICATION: 'flask-outline',
  WEIGHT: 'scale-outline',
};

/** "Tudo · Vacinas · Desparasitação · Consultas · Medicação · Peso" → the `?type=` of each. */
export const HEALTH_FILTERS = {
  all: [],
  vaccines: ['VACCINE'],
  deworming: ['DEWORMING_INTERNAL', 'DEWORMING_EXTERNAL'],
  visits: ['VET_VISIT'],
  medication: ['MEDICATION'],
  weight: ['WEIGHT'],
} as const satisfies Record<string, readonly HealthEntryType[]>;
export type HealthFilter = keyof typeof HEALTH_FILTERS;
export const HEALTH_FILTER_KEYS = Object.keys(HEALTH_FILTERS) as HealthFilter[];

/** "Raiva", or "12,4 kg" for a weight. */
export function entryHeadline(entry: HealthEntry, t: Translate, locale: string): string {
  if (entry.type === 'WEIGHT') {
    return entry.weightKg === null
      ? t('health.type.WEIGHT')
      : t('health.weight.value', { kg: formatWeight(entry.weightKg, locale) });
  }
  return entry.title ?? t(`health.type.${entry.type}`);
}

/** "Em atraso há 3 dias", "Hoje", "Amanhã", "Daqui a 5 dias" (`today` = the phone's day). */
export function dueLabel(nextDueAt: string, today: string, t: Translate): string {
  const days = daysBetweenIso(today, nextDueAt);
  if (days < 0) return t('health.due.overdue', { count: -days });
  if (days === 0) return t('health.due.today');
  if (days === 1) return t('health.due.tomorrow');
  return t('health.due.inDays', { count: days });
}

export type UpcomingGroup = 'overdue' | 'today' | 'soon' | 'later';
const GROUP_OF: Record<HealthDueStatus, UpcomingGroup> = {
  OVERDUE: 'overdue',
  TODAY: 'today',
  SOON: 'soon',
  LATER: 'later',
};
const GROUP_ORDER: readonly UpcomingGroup[] = ['overdue', 'today', 'soon', 'later'];

/** "Em atraso", "Hoje", "Próximos 30 dias", "Mais tarde" — only the non-empty ones, in order. */
export function groupUpcoming<T extends { nextDueAt: string | null }>(
  items: readonly T[],
  today: string,
): { group: UpcomingGroup; items: T[] }[] {
  const buckets = new Map<UpcomingGroup, T[]>();
  for (const item of items) {
    if (!item.nextDueAt) continue;
    const group = GROUP_OF[dueStatus(item.nextDueAt, today)];
    buckets.set(group, [...(buckets.get(group) ?? []), item]);
  }
  return GROUP_ORDER.filter((g) => buckets.has(g)).map((group) => ({
    group,
    items: buckets.get(group)!,
  }));
}
