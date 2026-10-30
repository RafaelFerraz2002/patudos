import { type Alert } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { Toggle } from '@/components/ui/Toggle';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { TextLink } from '@/components/ui/TextLink';
import { AlertPushBanner } from '@/features/alerts/AlertPushBanner';
import { AlertStatusBadge } from '@/features/alerts/AlertStatusBadge';
import { alertAnimalAttributes } from '@/features/alerts/attributes';
import { formatDateTime } from '@/features/alerts/DateTimeField';
import { formatEuros } from '@/features/alerts/form-mapping';
import { useHandledHaveIts } from '@/features/alerts/handled-have-it-store';
import { HaveItCard, latestHaveIt } from '@/features/alerts/HaveItCard';
import { useAlert, useAlertSightings } from '@/features/alerts/queries';
import { SightingRow } from '@/features/alerts/SightingRow';
import { TrailMap, trailSteps } from '@/features/alerts/TrailMap';
import { useAlertActions } from '@/features/alerts/use-alert-actions';
import { getErrorCode } from '@/features/auth/error-message';
import { useOpenConversation } from '@/features/chat/use-open-conversation';
import { PhotoCarousel } from '@/features/posts/PhotoCarousel';
import { ReportSheet } from '@/features/posts/ReportSheet';
import { formatRelativeTime } from '@/features/posts/time';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export default function AlertDetailScreen() {
  const { t } = useTranslation();
  // `focus`: a sighting to scroll to (the HAVE_IT / QR_SCAN push opens the alert on it).
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const alert = useAlert(id);
  // The pull-to-refresh spinner follows the user's pulls only, never the background polling.
  const [pulled, setPulled] = useState(false);
  const { refetch } = alert;
  const poll = useCallback(() => void refetch(), [refetch]);
  const pull = useCallback(() => {
    setPulled(true);
    void refetch().finally(() => setPulled(false));
  }, [refetch]);
  const notFound =
    alert.error instanceof ApiClientError &&
    (alert.error.statusCode === 404 || alert.error.code === 'ALERT_NOT_FOUND');

  return (
    <>
      <Stack.Screen options={{ title: alert.data?.animal.name ?? t('alerts.form.title') }} />
      <Screen>
        {alert.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : alert.isError ? (
          notFound ? (
            <StateView
              kind="empty"
              title={t('errors.ALERT_NOT_FOUND')}
              icon="help-circle-outline"
            />
          ) : (
            <StateView
              kind="error"
              title={t('alerts.detail.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void alert.refetch()}
            />
          )
        ) : (
          <AlertDetail
            alert={alert.data}
            focus={typeof focus === 'string' && focus ? focus : null}
            refreshing={pulled}
            onRefresh={pull}
            onPoll={poll}
          />
        )}
      </Screen>
    </>
  );
}

function openInMaps(lat: number, lng: number, label: string) {
  const q = encodeURIComponent(`${lat},${lng}(${label})`);
  const url =
    Platform.OS === 'ios'
      ? `maps:?q=${encodeURIComponent(label)}&ll=${lat},${lng}`
      : `geo:${lat},${lng}?q=${q}`;
  void Linking.openURL(url).catch(() => undefined);
}

function AlertDetail({
  alert,
  focus,
  refreshing,
  onRefresh,
  onPoll,
}: {
  alert: Alert;
  focus: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  /** Background re-read (no spinner). */
  onPoll: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const status = useSession((s) => s.status);
  // Others can't list the sightings of a resolved alert (the API answers 404).
  const sightings = useAlertSightings(
    alert.id,
    'seenAt',
    alert.isMine || alert.status === 'ACTIVE',
  );
  const actions = useAlertActions(alert);
  const chat = useOpenConversation((err) => {
    const generic = t('errors.INTERNAL_ERROR');
    const code = getErrorCode(err);
    actions.setNotice({
      kind: 'error',
      text: code ? t(`errors.${code}`, { defaultValue: generic }) : generic,
    });
  });
  const [sheet, setSheet] = useState<'found' | 'cancel' | 'report' | null>(null);
  const [publishReunion, setPublishReunion] = useState(true);

  const active = alert.status === 'ACTIVE';
  const isOwner = alert.isMine;
  // Someone else's resolved alert (FOUND: the happy ending for those who helped): read-only,
  // without the last-seen point, the reward, the trail or any action.
  const readOnly = !isOwner && !active;
  const lastSeenPoint = alert.lastSeenLocation;
  // How many people nearby the alert reached (owner only; counted just after creation).
  const notified = isOwner && active ? alert.notifiedCount : null;
  const nobodyNotified = notified === 0;
  const counting = isOwner && active && alert.notifiedCount === null;
  useEffect(() => {
    // Only right after creation: older alerts (before the count existed) stay without one.
    if (!counting || Date.now() - new Date(alert.createdAt).getTime() > NOTIFIED_WAIT_MS) return;
    const timer = setTimeout(onPoll, NOTIFIED_POLL_MS);
    return () => clearTimeout(timer);
  }, [counting, alert.createdAt, onPoll]);
  const now = new Date();
  const lastSeenRelative = formatRelativeTime(alert.lastSeenAt, now, i18n.language, t);
  const lastSeenAbsolute = formatDateTime(alert.lastSeenAt, i18n.language);
  const trail = sightings.data ?? [];
  // Trail numbers (oldest = 1), the same as the markers on the map ("Está comigo" has none).
  const steps = trailSteps(trail);
  const closeSheet = () => setSheet(null);
  // Owner: the newest "Está comigo" (web, app or collar QR find) is pinned at the top.
  const handledHaveIts = useHandledHaveIts((s) => s.ids);
  const haveIt = isOwner && active ? latestHaveIt(trail, handledHaveIts) : null;
  const haveItCount = haveIt ? trail.filter((s) => s.kind === 'HAVE_IT').length : 0;

  // Scroll to a sighting once both the list and its row have been laid out.
  const scrollRef = useRef<ScrollView>(null);
  const listY = useRef<number | null>(null);
  const rowY = useRef(new Map<string, number>());
  const scrollTarget = useRef<string | null>(focus);
  const tryScroll = useCallback(() => {
    const target = scrollTarget.current;
    const y = target ? rowY.current.get(target) : undefined;
    if (listY.current === null || y === undefined) return;
    scrollTarget.current = null;
    scrollRef.current?.scrollTo({ y: Math.max(0, listY.current + y - spacing.md), animated: true });
  }, []);
  const scrollToSighting = (sightingId: string) => {
    scrollTarget.current = sightingId;
    tryScroll();
  };
  const messageReporter = (sightingId: string) =>
    chat.open({ contextType: 'SIGHTING', contextId: sightingId });

  const onReport = () => {
    if (status !== 'signedIn') router.push('/(auth)/login');
    else setSheet('report');
  };

  return (
    <>
      {!isOwner && !readOnly ? (
        <Stack.Screen
          options={{
            headerRight: () => (
              <IconButton
                icon="flag-outline"
                accessibilityLabel={t('alerts.detail.report')}
                onPress={onReport}
              />
            ),
          }}
        />
      ) : null}
      <ScrollView
        testID="alert-detail-scroll"
        ref={scrollRef}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              onRefresh();
              void sightings.refetch();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {haveIt ? (
          <View style={styles.haveIt}>
            <HaveItCard
              sighting={haveIt}
              animalName={alert.animal.name}
              count={haveItCount}
              onMessage={() => messageReporter(haveIt.id)}
              messagePending={chat.pendingId === haveIt.id}
              onSeeAll={() => scrollToSighting(haveIt.id)}
              onHandled={() => useHandledHaveIts.getState().markHandled(haveIt.id)}
              onOpenMap={
                haveIt.locationProvided
                  ? () => openInMaps(haveIt.location.lat, haveIt.location.lng, alert.animal.name)
                  : undefined
              }
            />
          </View>
        ) : null}

        {alert.photos.length > 0 ? (
          <PhotoCarousel photos={alert.photos} width={width} hiRes />
        ) : null}

        <View style={styles.block}>
          <View style={styles.titleRow}>
            <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
              {alert.animal.name}
            </Text>
            <AlertStatusBadge status={alert.status} />
          </View>
          <Text style={[styles.muted, { color: colors.muted }]}>
            {alertAnimalAttributes(alert.animal, t, i18n.language)}
          </Text>
          <Text style={[styles.muted, { color: colors.muted }]}>
            {t('animals.detail.ownerLine', { name: alert.owner.displayName })}
          </Text>
          {actions.notice ? <Notice kind={actions.notice.kind} text={actions.notice.text} /> : null}
          {isOwner && active ? (
            // While it is lost, sharing is what helps most: the main action, right under the name.
            <>
              <AlertPushBanner alertId={alert.id} animalName={alert.animal.name} />
              {notified !== null ? (
                <View
                  testID="alert-notified"
                  style={[
                    styles.notified,
                    {
                      backgroundColor: colors.surface,
                      borderColor: nobodyNotified ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.value, { color: colors.text }]}>
                    {nobodyNotified
                      ? t('alerts.detail.notifiedNone')
                      : t('alerts.detail.notifiedCount', { count: notified })}
                  </Text>
                </View>
              ) : null}
              <View style={styles.row}>
                <Button
                  testID="alert-share-primary"
                  label={t('alerts.detail.share')}
                  onPress={() => void actions.share()}
                  style={styles.flex}
                />
                <Button
                  label={t('alerts.detail.poster')}
                  variant="secondary"
                  onPress={actions.downloadPoster}
                  loading={actions.posterPending}
                  style={styles.flex}
                />
              </View>
            </>
          ) : null}
        </View>

        {readOnly ? (
          <View
            testID="alert-found-card"
            accessible
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.success }]}
          >
            <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
              {t('alerts.detail.foundCardTitle')}
            </Text>
            <Text style={[styles.value, { color: colors.text }]}>
              {t('alerts.detail.foundCardBody', { name: alert.animal.name })}
            </Text>
          </View>
        ) : null}

        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View accessible>
            <Text style={[styles.label, { color: colors.muted }]}>
              {t('alerts.detail.lastSeen')}
            </Text>
            <Text style={[styles.value, { color: colors.text }]}>
              {lastSeenRelative}
              {lastSeenAbsolute && lastSeenAbsolute !== lastSeenRelative
                ? ` · ${lastSeenAbsolute}`
                : ''}
            </Text>
          </View>
          {lastSeenPoint ? (
            <TextLink
              label={t('common.openInMaps')}
              onPress={() => openInMaps(lastSeenPoint.lat, lastSeenPoint.lng, alert.animal.name)}
            />
          ) : null}
          {alert.rewardCents ? (
            <View accessible>
              <Text style={[styles.label, { color: colors.muted }]}>
                {t('alerts.detail.reward')}
              </Text>
              <Text style={[styles.value, { color: colors.text }]}>
                {t('alerts.detail.rewardValue', {
                  amount: formatEuros(alert.rewardCents, i18n.language),
                })}
              </Text>
            </View>
          ) : null}
          {alert.animal.distinctiveMarks ? (
            <View accessible>
              <Text style={[styles.label, { color: colors.muted }]}>
                {t('animals.detail.marks')}
              </Text>
              <Text style={[styles.value, { color: colors.text }]}>
                {alert.animal.distinctiveMarks}
              </Text>
            </View>
          ) : null}
          {alert.description ? (
            <View accessible>
              <Text style={[styles.label, { color: colors.muted }]}>
                {t('alerts.form.description')}
              </Text>
              <Text style={[styles.value, { color: colors.text }]}>{alert.description}</Text>
            </View>
          ) : null}
        </View>

        {lastSeenPoint ? (
          <View style={styles.block}>
            <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
              {t('alerts.detail.trail')}
            </Text>
            <TrailMap
              lastSeen={lastSeenPoint}
              lastSeenAt={alert.lastSeenAt}
              sightings={trail}
              showApproximateNote={!isOwner && trail.some((s) => s.approximate)}
            />
          </View>
        ) : null}

        <View style={styles.block}>
          {isOwner ? (
            active ? (
              <>
                <Button
                  label={t('alerts.detail.matchesCount', { count: alert.matchesCount })}
                  variant="secondary"
                  onPress={() =>
                    router.push({ pathname: '/alerts/[id]/matches', params: { id: alert.id } })
                  }
                />
                {/* Closing the alert happens once, at the end: secondary (a sheet confirms it). */}
                <Button
                  testID="alert-mark-found"
                  label={t('alerts.detail.markFound')}
                  variant="secondary"
                  onPress={() => setSheet('found')}
                />
                {/* Destructive: red and set apart from the neutral actions above. */}
                <Button
                  testID="alert-cancel"
                  label={t('alerts.detail.cancel')}
                  variant="danger"
                  onPress={() => setSheet('cancel')}
                  style={styles.dangerAction}
                />
              </>
            ) : null
          ) : active ? (
            <>
              <Button
                testID="alert-i-saw-it"
                label={t('alerts.detail.iSawIt')}
                onPress={() =>
                  router.push({ pathname: '/alerts/[id]/sighting', params: { id: alert.id } })
                }
              />
              <Button
                label={t('alerts.detail.contactOwner')}
                variant="secondary"
                onPress={actions.contactOwner}
                loading={actions.contactPending}
              />
              <Button
                label={t('alerts.detail.share')}
                variant="secondary"
                onPress={() => void actions.share()}
              />
            </>
          ) : null}
        </View>

        {readOnly ? null : (
          <View
            style={styles.block}
            onLayout={(e) => {
              listY.current = e.nativeEvent.layout.y;
              tryScroll();
            }}
          >
            <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
              {t('alerts.detail.sightingsTitle', { count: alert.sightingsCount })}
            </Text>
            {sightings.isPending ? (
              <StateView kind="loading" title={t('common.loading')} />
            ) : sightings.isError ? (
              <StateView
                kind="error"
                title={t('alerts.detail.sightingsError')}
                actionLabel={t('common.retry')}
                onAction={() => void sightings.refetch()}
              />
            ) : trail.length === 0 ? (
              <StateView kind="empty" icon="eye-outline" title={t('alerts.detail.noSightings')} />
            ) : (
              // Newest first; the number matches the marker on the trail map (oldest = 1).
              trail
                .map((sighting) => ({ sighting, step: steps.get(sighting.id) ?? null }))
                .reverse()
                .map(({ sighting, step }) => (
                  <View
                    key={sighting.id}
                    onLayout={(e) => {
                      rowY.current.set(sighting.id, e.nativeEvent.layout.y);
                      tryScroll();
                    }}
                  >
                    <SightingRow
                      sighting={sighting}
                      step={step}
                      onMessage={isOwner ? () => messageReporter(sighting.id) : undefined}
                      messagePending={chat.pendingId === sighting.id}
                      focused={sighting.id === focus}
                    />
                  </View>
                ))
            )}
          </View>
        )}
      </ScrollView>

      <ActionSheet
        visible={sheet === 'found'}
        onClose={closeSheet}
        title={t('alerts.detail.foundTitle')}
        message={t('alerts.detail.foundBody')}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            label: t('alerts.detail.foundConfirm'),
            icon: 'checkmark-circle-outline',
            loading: actions.markFoundPending,
            onPress: () => actions.markFound(publishReunion, closeSheet),
          },
        ]}
      >
        <View style={styles.switchRow}>
          <Text style={[styles.flex, styles.value, { color: colors.text }]}>
            {t('alerts.detail.foundShare')}
          </Text>
          <Toggle
            value={publishReunion}
            onValueChange={setPublishReunion}
            accessibilityLabel={t('alerts.detail.foundShare')}
          />
        </View>
      </ActionSheet>

      <ActionSheet
        visible={sheet === 'cancel'}
        onClose={closeSheet}
        title={t('alerts.detail.cancelTitle')}
        message={t('alerts.detail.cancelBody')}
        cancelLabel={t('common.back')}
        actions={[
          {
            key: 'confirm',
            testID: 'alert-cancel-confirm',
            label: t('alerts.detail.cancelConfirm'),
            icon: 'close-circle-outline',
            destructive: true,
            loading: actions.cancelPending,
            onPress: () => actions.cancel(closeSheet),
          },
        ]}
      />

      <ReportSheet
        visible={sheet === 'report'}
        onClose={closeSheet}
        target={{ targetType: 'ALERT', targetId: alert.id }}
        onResult={actions.setNotice}
      />
    </>
  );
}

/** After creating an alert, re-read it every few seconds until the fan-out stored its count. */
const NOTIFIED_POLL_MS = 3_000;
const NOTIFIED_WAIT_MS = 2 * 60_000;

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl * 2, gap: spacing.md },
  block: { paddingHorizontal: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  name: { fontSize: 26, fontWeight: '800' },
  muted: { fontSize: 15 },
  card: {
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  label: { fontSize: 13 },
  value: { fontSize: 16, lineHeight: 22 },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', gap: spacing.sm },
  notified: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  flex: { flex: 1 },
  dangerAction: { marginTop: spacing.lg },
  haveIt: { paddingTop: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIN_TOUCH },
});
