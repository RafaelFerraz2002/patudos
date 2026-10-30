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
import { Notice } from '@/components/ui/Notice';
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
      {stats.data && stats.isError ? (
        <Notice kind="error" text={t('moderation.stats.staleError')} />
      ) : null}
      {stats.data ? (
        <View
          style={stats.isPlaceholderData ? styles.stale : undefined}
          accessibilityState={{ busy: stats.isPlaceholderData }}
        >
          <StatsCards stats={stats.data} />
        </View>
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
  const rate = formatRate(stats.alerts.foundRate, locale);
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

      <StatsCard title={t(`${k}.sections.alerts`)} hint={t(`${k}.hints.alerts`)}>
        <StatRow
          testID="stats-alerts-created"
          label={t(`${k}.alerts.created`)}
          value={count(stats.alerts.created)}
          strong
        />
        <StatRow label={t(`${k}.alerts.found`)} value={count(stats.alerts.found)} nested />
        <StatRow label={t(`${k}.alerts.cancelled`)} value={count(stats.alerts.cancelled)} nested />
        <StatRow
          label={t(`${k}.alerts.stillActive`)}
          value={count(stats.alerts.stillActive)}
          nested
        />
        <StatRow
          testID="stats-found-rate"
          label={t(`${k}.alerts.foundRate`)}
          value={
            rate === null
              ? null
              : t(`${k}.alerts.foundRateValue`, {
                  rate,
                  found: count(stats.alerts.found),
                  created: count(stats.alerts.created),
                })
          }
          strong
        />
        <StatRow
          testID="stats-median-hours"
          label={t(`${k}.alerts.medianToFound`)}
          value={duration ? t(`${k}.units.${duration.unit}`, { value: duration.value }) : null}
        />
        <StatRow
          label={t(`${k}.alerts.notifiedMedian`)}
          value={formatDecimal(stats.alerts.notifiedMedian, locale)}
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

      <StatsCard title={t(`${k}.sections.activity`)} hint={t(`${k}.hints.activity`)}>
        <StatRow
          testID="stats-sightings-created"
          label={t(`${k}.sightings.created`)}
          value={count(stats.sightings.created)}
          strong
        />
        <StatRow
          testID="stats-found-in-range"
          label={t(`${k}.alerts.foundInRange`)}
          value={count(stats.alerts.foundInRange)}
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

function StatsCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {hint ? <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text> : null}
      {children}
    </View>
  );
}

/**
 * One number; read as a single "label: value" element. `null` → "—" read as "sem dados".
 * `nested`: a part of the row above (the states of the alerts created), indented.
 */
function StatRow({
  label,
  value,
  strong,
  nested,
  testID,
}: {
  label: string;
  value: string | null;
  strong?: boolean;
  nested?: boolean;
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
      style={[styles.row, nested && styles.nested, { borderTopColor: colors.border }]}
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
  hint: { fontSize: 13, lineHeight: 18, marginBottom: spacing.sm },
  nested: { paddingLeft: spacing.lg },
  stale: { opacity: 0.7 },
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
