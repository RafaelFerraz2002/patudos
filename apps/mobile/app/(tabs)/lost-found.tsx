import { type Alert, type FoundReport } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StateView } from '@/components/ui/StateView';
import { AlertCard } from '@/features/alerts/AlertCard';
import { useMyAlerts, useNearbyAlerts } from '@/features/alerts/queries';
import {
  RADIUS_OPTIONS_KM,
  type RadiusKm,
  roundCoords,
  useFeedStore,
} from '@/features/feed/feed-store';
import { LocationCard } from '@/features/feed/LocationCard';
import { useApproxLocation } from '@/features/feed/use-location';
import { FoundCard } from '@/features/found/FoundCard';
import { useMyFoundReports, useNearbyFoundReports } from '@/features/found/queries';
import { usePendingOutboxCount } from '@/offline/use-outbox';
import { spacing, useTheme } from '@/theme';

const DEFAULT_RADIUS: RadiusKm = 10;

type NearbyKind = 'alerts' | 'found';
type NearbyRow = { kind: 'alert'; alert: Alert } | { kind: 'found'; report: FoundReport };

export default function LostFoundScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const userId = useSession((s) => s.user?.id);
  const pending = usePendingOutboxCount(userId);
  useMe();

  // The nearby position is shared with the feed so switching tabs never re-locates.
  const coords = useFeedStore((s) => s.coords);
  const setCoords = useFeedStore((s) => s.setCoords);
  const [radiusKm, setRadiusKm] = useState<RadiusKm>(DEFAULT_RADIUS);
  const location = useApproxLocation();
  const { request } = location;

  // Permission already granted → locate silently; otherwise the card explains first.
  useEffect(() => {
    if (!coords) void request({ silent: true });
  }, [coords, request]);
  useEffect(() => {
    if (location.coords) setCoords(roundCoords(location.coords));
  }, [location.coords, setCoords]);

  const [nearbyKind, setNearbyKind] = useState<NearbyKind>('alerts');
  const params = coords ? { ...coords, radiusKm } : null;
  // Only the visible list is enabled; the other one keeps its cache for a quick switch back.
  const nearbyAlerts = useNearbyAlerts(nearbyKind === 'alerts' ? params : null);
  const nearbyFound = useNearbyFoundReports(nearbyKind === 'found' ? params : null);
  const nearby = nearbyKind === 'alerts' ? nearbyAlerts : nearbyFound;
  const items: NearbyRow[] =
    nearbyKind === 'alerts'
      ? (nearbyAlerts.data?.pages.flatMap((page) => page.items) ?? []).map((alert) => ({
          kind: 'alert' as const,
          alert,
        }))
      : (nearbyFound.data?.pages.flatMap((page) => page.items) ?? []).map((report) => ({
          kind: 'found' as const,
          report,
        }));
  const signedIn = status === 'signedIn';
  const myAlerts = useMyAlerts('ACTIVE');
  const myFound = useMyFoundReports();

  const openAlert = useCallback(
    (alert: Alert) => router.push({ pathname: '/alerts/[id]', params: { id: alert.id } }),
    [router],
  );
  const openFound = useCallback(
    (report: FoundReport) => router.push({ pathname: '/found/[id]', params: { id: report.id } }),
    [router],
  );
  const loadMore = useCallback(() => {
    if (nearby.hasNextPage && !nearby.isFetchingNextPage) void nearby.fetchNextPage();
  }, [nearby]);

  const header = (
    <View style={styles.header}>
      <View style={styles.ctas}>
        {status === 'signedOut' ? (
          <Notice kind="info" text={t('lostFound.signInToCreate')} />
        ) : null}
        <Button
          testID="lost-found-lost-cta"
          label={t('lostFound.lostCta')}
          onPress={() => router.push(signedIn ? '/alerts/new' : '/(auth)/login')}
          disabled={status === 'loading'}
        />
        <Button
          testID="lost-found-found-cta"
          label={t('lostFound.foundCta')}
          variant="secondary"
          onPress={() => router.push(signedIn ? '/found/new' : '/(auth)/login')}
          disabled={status === 'loading'}
        />
        {pending > 0 ? (
          <Notice kind="info" text={t('common.outboxPending', { count: pending })} />
        ) : null}
      </View>

      {signedIn ? (
        <Section title={t('lostFound.myAlerts')}>
          {myAlerts.isPending ? (
            <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
          ) : myAlerts.isError ? (
            <StateView
              kind="error"
              title={t('alerts.list.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void myAlerts.refetch()}
            />
          ) : myAlerts.data.length === 0 ? (
            <Text style={[styles.hint, { color: colors.muted }]}>
              {t('alerts.list.myEmptyHint')}
            </Text>
          ) : (
            myAlerts.data.map((alert) => (
              <AlertCard key={alert.id} alert={alert} onPress={() => openAlert(alert)} />
            ))
          )}
        </Section>
      ) : null}

      {signedIn ? (
        <Section title={t('lostFound.myFound')}>
          {myFound.isPending ? (
            <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
          ) : myFound.isError ? (
            <StateView
              kind="error"
              title={t('found.list.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void myFound.refetch()}
            />
          ) : myFound.data.length === 0 ? (
            <Text style={[styles.hint, { color: colors.muted }]}>
              {t('found.list.myEmptyHint')}
            </Text>
          ) : (
            myFound.data.map((report) => (
              <FoundCard key={report.id} report={report} onPress={() => openFound(report)} />
            ))
          )}
        </Section>
      ) : null}

      <Section title={t('lostFound.nearby')}>
        <SegmentedControl
          segments={[
            { key: 'alerts', label: t('lostFound.nearbyAlerts') },
            { key: 'found', label: t('lostFound.nearbyFound') },
          ]}
          value={nearbyKind}
          onChange={setNearbyKind}
          accessibilityLabel={t('lostFound.nearbyKind')}
        />
        {coords ? (
          <View
            style={styles.chips}
            accessibilityRole="radiogroup"
            accessibilityLabel={t('social.feed.radius')}
          >
            {RADIUS_OPTIONS_KM.map((km) => (
              <Chip
                key={km}
                label={t('alerts.list.radius', { km })}
                selected={km === radiusKm}
                onPress={() => setRadiusKm(km)}
                accessibilityLabel={t('alerts.list.radiusLabel', { km })}
              />
            ))}
          </View>
        ) : null}
      </Section>
    </View>
  );

  const empty = !coords ? (
    <LocationCard location={location} />
  ) : nearby.isPending ? (
    <StateView kind="loading" title={t('common.loading')} />
  ) : nearby.isError ? (
    <StateView
      kind="error"
      title={t(nearbyKind === 'alerts' ? 'alerts.list.loadError' : 'found.list.loadError')}
      actionLabel={t('common.retry')}
      onAction={() => void nearby.refetch()}
    />
  ) : nearbyKind === 'alerts' ? (
    <StateView
      kind="empty"
      icon="navigate-outline"
      title={t('lostFound.emptyTitle')}
      body={t('alerts.list.nearbyEmpty')}
    />
  ) : (
    <StateView kind="empty" icon="navigate-outline" title={t('found.list.nearbyEmpty')} />
  );

  return (
    <Screen>
      <FlatList
        data={items}
        keyExtractor={(row) => (row.kind === 'alert' ? row.alert.id : row.report.id)}
        renderItem={({ item }) => (
          <View style={styles.item}>
            {item.kind === 'alert' ? (
              <AlertCard alert={item.alert} onPress={() => openAlert(item.alert)} showDistance />
            ) : (
              <FoundCard report={item.report} onPress={() => openFound(item.report)} showDistance />
            )}
          </View>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.content}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl
            refreshing={nearby.isRefetching && !nearby.isFetchingNextPage}
            onRefresh={() => {
              if (coords) void nearby.refetch();
              if (signedIn) {
                void myAlerts.refetch();
                void myFound.refetch();
              }
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListFooterComponent={
          nearby.isFetchingNextPage ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : null
        }
      />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  header: { gap: spacing.md, paddingBottom: spacing.sm },
  ctas: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  section: { paddingHorizontal: spacing.md, gap: spacing.sm },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  hint: { fontSize: 14 },
  chips: { flexDirection: 'row', gap: spacing.sm },
  item: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  footer: { marginVertical: spacing.md },
});
