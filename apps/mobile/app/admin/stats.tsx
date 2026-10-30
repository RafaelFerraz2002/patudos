import {
  type AdminStats,
  STATS_DEFAULT_DAYS,
  STATS_PRESETS,
  type StatsPreset,
} from '@patudos/shared';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StateView } from '@/components/ui/StateView';
import { AdminGate } from '@/features/admin/AdminGate';
import {
  formatCount,
  formatDecimal,
  formatDuration,
  formatRate,
} from '@/features/admin/stats-format';
import { useAdminStats } from '@/features/admin/stats-queries';
import { formatCalendarDate } from '@/lib/format';
import { radius, spacing, useTheme } from '@/theme';

/**
 * Admin statistics (decision 199): counts of the current database for the last 7 / 30 / 90 days.
 * Numbers only — no charts, no per-user rows; "—" (read "sem dados") where there is nothing to
 * compute, never a made-up 0.
 */
export default function AdminStatsScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('moderation.stats.title') }} />
      <Screen>
        <AdminGate>{() => <StatsBody />}</AdminGate>
      </Screen>
    </>
  );
}

function StatsBody() {
  const { t } = useTranslation();
  const [days, setDays] = useState<StatsPreset>(STATS_DEFAULT_DAYS);
  const stats = useAdminStats(days);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={stats.isRefetching}
          onRefresh={() => void stats.refetch()}
          accessibilityLabel={t('common.loading')}
        />
      }
    >
      <SegmentedControl
        testID="stats-range"
        segments={STATS_PRESETS.map((key) => ({
          key: String(key) as `${StatsPreset}`,
          label: t(`moderation.stats.range.${key}`),
        }))}
        value={String(days) as `${StatsPreset}`}
        onChange={(key) => setDays(Number(key) as StatsPreset)}
        accessibilityLabel={t('moderation.stats.rangeLabel')}
      />
      {stats.data ? (
        <StatsCards stats={stats.data} />
      ) : stats.isError ? (
        <StateView
          kind="error"
          title={t('moderation.stats.loadError')}
          actionLabel={t('common.retry')}
          onAction={() => void stats.refetch()}
        />
      ) : (
        <StateView kind="loading" title={t('common.loading')} />
      )}
    </ScrollView>
  );
}

function StatsCards({ stats }: { stats: AdminStats }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const locale = i18n.language;
  const count = (n: number) => formatCount(n, locale);
  const duration = formatDuration(stats.alerts.medianHoursToFound, locale);
  const k = 'moderation.stats';

  return (
    <View style={styles.cards}>
      <View style={styles.caption}>
        <Text style={[styles.range, { color: colors.text }]}>
          {t(`${k}.rangeDates`, {
            from: formatCalendarDate(stats.range.from, locale),
            to: formatCalendarDate(stats.range.to, locale),
          })}
        </Text>
        <Text style={[styles.note, { color: colors.muted }]}>{t(`${k}.caption`)}</Text>
      </View>

      <StatsCard title={t(`${k}.sections.alerts`)}>
        <StatRow
          testID="stats-alerts-created"
          label={t(`${k}.alerts.created`)}
          value={count(stats.alerts.created)}
          strong
        />
        <StatRow label={t(`${k}.alerts.found`)} value={count(stats.alerts.found)} />
        <StatRow label={t(`${k}.alerts.cancelled`)} value={count(stats.alerts.cancelled)} />
        <StatRow label={t(`${k}.alerts.stillActive`)} value={count(stats.alerts.stillActive)} />
        <StatRow
          testID="stats-found-rate"
          label={t(`${k}.alerts.foundRate`)}
          value={formatRate(stats.alerts.foundRate, locale)}
          strong
        />
        <StatRow
          testID="stats-median-hours"
          label={t(`${k}.alerts.medianToFound`)}
          value={duration ? t(`${k}.units.${duration.unit}`, { value: duration.value }) : null}
        />
        <StatRow label={t(`${k}.alerts.foundInRange`)} value={count(stats.alerts.foundInRange)} />
        <StatRow
          label={t(`${k}.alerts.notifiedMedian`)}
          value={formatDecimal(stats.alerts.notifiedMedian, locale)}
        />
      </StatsCard>

      <StatsCard title={t(`${k}.sections.sightings`)}>
        <StatRow
          testID="stats-sightings-created"
          label={t(`${k}.sightings.created`)}
          value={count(stats.sightings.created)}
          strong
        />
        <StatRow
          testID="stats-sightings-mean"
          label={t(`${k}.sightings.perAlertMean`)}
          value={formatDecimal(stats.sightings.perAlertMean, locale)}
        />
        <StatRow
          label={t(`${k}.sightings.perAlertMedian`)}
          value={formatDecimal(stats.sightings.perAlertMedian, locale)}
        />
      </StatsCard>

      <StatsCard title={t(`${k}.sections.now`)}>
        <StatRow
          testID="stats-active-alerts"
          label={t(`${k}.now.activeAlerts`)}
          value={count(stats.now.activeAlerts)}
          strong
        />
        <StatRow
          testID="stats-active-zones"
          label={t(`${k}.now.activeZones`)}
          value={count(stats.now.activeAlertZones)}
          strong
        />
      </StatsCard>

      <StatsCard title={t(`${k}.sections.other`)}>
        <StatRow label={t(`${k}.other.users`)} value={count(stats.users.created)} />
        <StatRow label={t(`${k}.other.foundReports`)} value={count(stats.foundReports.created)} />
        <StatRow label={t(`${k}.other.qrScans`)} value={count(stats.qrScans.created)} />
      </StatsCard>
    </View>
  );
}

function StatsCard({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** One number; read as a single "label: value" element. `null` → "—" read as "sem dados". */
function StatRow({
  label,
  value,
  strong,
  testID,
}: {
  label: string;
  value: string | null;
  strong?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const noData = t('moderation.stats.noData');
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${value ?? noData}`}
      style={[styles.row, { borderTopColor: colors.border }]}
    >
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <Text
        style={[styles.value, strong && styles.valueStrong, { color: colors.text }]}
        accessibilityLabel={value === null ? noData : undefined}
      >
        {value ?? '—'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md, flexGrow: 1 },
  cards: { gap: spacing.md },
  caption: { gap: spacing.xs },
  range: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 18 },
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  label: { flex: 1, fontSize: 15, lineHeight: 20 },
  value: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  valueStrong: { fontSize: 20, fontWeight: '700' },
});
