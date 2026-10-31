import { Ionicons } from '@expo/vector-icons';
import { type HealthEntry, localTodayIso } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Notice } from '@/components/ui/Notice';
import { StateView } from '@/components/ui/StateView';
import { TextLink } from '@/components/ui/TextLink';
import { formatCalendarDate, formatWeight } from '@/lib/format';
import { usePushPermission } from '@/notifications/use-push-permission';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { HealthEntryRow } from './HealthEntryRow';
import { HEALTH_FILTER_KEYS, HEALTH_FILTERS, type HealthFilter } from './labels';
import { useHealthEntries, useLatestWeights, useUpcomingHealth } from './queries';
import { UpcomingRow } from './UpcomingRow';

/** Upcoming items shown at the top of the tab (the full list is "Próximos cuidados"). */
const TAB_UPCOMING_MAX = 5;

interface Props {
  animal: { id: string; name: string };
  /** The animal has an ACTIVE alert: reminders are paused (decision 175), and the tab says so. */
  lost?: boolean;
}

/**
 * "Saúde" tab of the owner's animal screen (R12): what is due next, the latest weight, "Adicionar
 * registo", the state of the reminders and the history filtered by type. Owner-only: the animal
 * screen only renders it for the owner, and the API answers 404 to anyone else.
 */
export function HealthTab({ animal, lost = false }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const today = localTodayIso(new Date());
  const openForm = (entryId: string) =>
    router.push({ pathname: '/animals/[id]/health/[entryId]', params: { id: animal.id, entryId } });
  const markDone = (entry: HealthEntry) =>
    router.push({
      pathname: '/animals/[id]/health/new',
      params: { id: animal.id, from: entry.id },
    });

  return (
    <View testID="health-tab" style={styles.tab}>
      {lost ? (
        <View testID="health-paused-lost">
          <Notice kind="info" text={t('health.list.pausedLost', { name: animal.name })} />
        </View>
      ) : null}
      <UpcomingSection
        animalId={animal.id}
        today={today}
        onOpen={(e) => openForm(e.id)}
        onMarkDone={markDone}
      />
      <LatestWeight animalId={animal.id} />
      <Button
        testID="health-add"
        label={t('health.list.add')}
        onPress={() =>
          router.push({ pathname: '/animals/[id]/health/new', params: { id: animal.id } })
        }
      />
      {/* Above the history: never at the end of a long, paginated list. */}
      <RemindersLine />
      <History animalId={animal.id} today={today} onOpen={openForm} />
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
      {children}
    </Text>
  );
}

function UpcomingSection({
  animalId,
  today,
  onOpen,
  onMarkDone,
}: {
  animalId: string;
  today: string;
  onOpen: (entry: HealthEntry) => void;
  onMarkDone: (entry: HealthEntry) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const upcoming = useUpcomingHealth(animalId);
  const all = (upcoming.data?.pages ?? []).flatMap((p) => p.items);
  const items = all.slice(0, TAB_UPCOMING_MAX);
  const truncated = all.length > TAB_UPCOMING_MAX || upcoming.hasNextPage;

  // Loading shows nothing here: the history below has the screen's one spinner.
  if (upcoming.isPending) return null;
  return (
    <View style={styles.section}>
      <SectionTitle>{t('health.list.upcomingTitle')}</SectionTitle>
      {upcoming.isError ? (
        <View style={styles.inlineError}>
          <Text style={[styles.body, { color: colors.danger }]}>
            {t('health.upcoming.loadError')}
          </Text>
          <TextLink label={t('health.list.retry')} onPress={() => void upcoming.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <Text style={[styles.body, { color: colors.muted }]}>{t('health.list.noUpcoming')}</Text>
      ) : (
        <>
          {items.map((item) => (
            <UpcomingRow
              key={item.id}
              item={item}
              today={today}
              onOpen={onOpen}
              onMarkDone={onMarkDone}
            />
          ))}
          {truncated ? (
            <TextLink
              testID="health-upcoming-all"
              label={t('health.list.seeAllUpcoming')}
              onPress={() => router.push('/health/upcoming')}
              style={styles.seeAll}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function LatestWeight({ animalId }: { animalId: string }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const weights = useLatestWeights(animalId);
  const [latest, previous] = weights.data ?? [];
  if (latest?.weightKg == null) return null;
  const kg = (value: number) => formatWeight(value, i18n.language);

  return (
    <View
      testID="health-weight-latest"
      style={[styles.weight, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessible
    >
      <Ionicons name="scale-outline" size={24} color={colors.primary} accessibilityElementsHidden />
      <View style={styles.weightText}>
        <Text style={[styles.weightLabel, { color: colors.muted }]}>
          {t('health.weight.title')}
        </Text>
        <Text style={[styles.weightValue, { color: colors.text }]}>
          {t('health.weight.latest', {
            kg: kg(latest.weightKg),
            date: formatCalendarDate(latest.date, i18n.language),
          })}
        </Text>
        {previous?.weightKg != null ? (
          <Text style={[styles.body, { color: colors.muted }]}>
            {t('health.weight.previous', { kg: kg(previous.weightKg) })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function History({
  animalId,
  today,
  onOpen,
}: {
  animalId: string;
  today: string;
  onOpen: (entryId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<HealthFilter>('all');
  const history = useHealthEntries(animalId, HEALTH_FILTERS[filter]);
  const entries = (history.data?.pages ?? []).flatMap((p) => p.items);

  return (
    <View style={styles.section}>
      <SectionTitle>{t('health.list.title')}</SectionTitle>
      <View style={styles.chips} accessibilityLabel={t('health.filter.label')}>
        {HEALTH_FILTER_KEYS.map((key) => (
          <Chip
            key={key}
            testID={`health-filter-${key}`}
            label={t(`health.filter.${key}`)}
            accessibilityHint={t('health.filter.label')}
            selected={filter === key}
            onPress={() => setFilter(key)}
          />
        ))}
      </View>
      {history.isPending ? (
        <StateView kind="loading" title={t('common.loading')} />
      ) : history.isError ? (
        <StateView
          kind="error"
          title={t('health.list.loadError')}
          actionLabel={t('health.list.retry')}
          onAction={() => void history.refetch()}
        />
      ) : entries.length === 0 && filter !== 'all' ? (
        // Only this type is missing: never "Ainda sem registos" over a booklet that has some.
        <Text testID="health-empty-filtered" style={[styles.body, { color: colors.muted }]}>
          {t('health.list.emptyFiltered')}
        </Text>
      ) : entries.length === 0 ? (
        <StateView
          kind="empty"
          icon="medkit-outline"
          title={t('health.list.empty')}
          body={t('health.list.emptyBody')}
        />
      ) : (
        <View style={styles.list}>
          {entries.map((entry) => (
            <HealthEntryRow
              key={entry.id}
              entry={entry}
              today={today}
              onPress={() => onOpen(entry.id)}
            />
          ))}
          {history.hasNextPage ? (
            <Button
              testID="health-load-more"
              label={t('health.list.loadMore')}
              variant="secondary"
              loading={history.isFetchingNextPage}
              onPress={() => void history.fetchNextPage()}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

/**
 * "Lembretes: ligados · Gerir" → "Próximos cuidados", where the switch is (R7). On, but with the
 * phone's notifications off, it says the reminders only reach the app's inbox.
 */
function RemindersLine() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const push = usePushPermission();
  const on = (me.data ?? sessionUser)?.healthReminders ?? true;
  const appOnly = on && push.state !== 'loading' && push.state !== 'granted';
  const text = t(
    appOnly
      ? 'health.list.remindersAppOnly'
      : on
        ? 'health.list.remindersOn'
        : 'health.list.remindersOff',
  );

  return (
    <Pressable
      testID="health-reminders-manage"
      accessibilityRole="button"
      accessibilityLabel={`${text}. ${t('health.list.manageA11y')}`}
      onPress={() => router.push('/health/upcoming')}
      style={({ pressed }) => [
        styles.reminders,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons
        name={on && !appOnly ? 'notifications-outline' : 'notifications-off-outline'}
        size={22}
        color={colors.muted}
        accessibilityElementsHidden
      />
      <Text style={[styles.remindersText, { color: colors.text }]}>{text}</Text>
      <Text style={[styles.manage, { color: colors.primary }]}>{t('health.list.manage')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tab: { paddingHorizontal: spacing.md, gap: spacing.lg },
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  inlineError: { gap: spacing.xs, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  list: { gap: spacing.sm },
  weight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  weightText: { flex: 1, gap: 2 },
  weightLabel: { fontSize: 13, fontWeight: '600' },
  weightValue: { fontSize: 18, fontWeight: '700' },
  reminders: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  remindersText: { flex: 1, fontSize: 15, paddingVertical: spacing.sm },
  seeAll: { alignSelf: 'flex-start', marginLeft: -spacing.sm },
  manage: { fontSize: 15, fontWeight: '700' },
});
