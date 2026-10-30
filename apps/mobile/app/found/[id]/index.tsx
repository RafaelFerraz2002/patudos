import { type FoundReport } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { UserName } from '@/components/ui/UserName';
import { type ActionNotice } from '@/features/alerts/use-alert-actions';
import { formatDateTime } from '@/features/alerts/DateTimeField';
import { getErrorCode } from '@/features/auth/error-message';
import { useStartConversation } from '@/features/chat/queries';
import { FoundStatusBadge } from '@/features/found/FoundStatusBadge';
import { ImmediateMatches } from '@/features/found/ImmediateMatches';
import { useFoundReport, useUpdateFoundReport } from '@/features/found/queries';
import { StaticPointMap } from '@/features/found/StaticPointMap';
import { useDismissFoundMatch } from '@/features/matches/queries';
import { HeldAtCard } from '@/features/organizations/HeldAtCard';
import { FoundGuidanceCard } from '@/features/places/FoundGuidanceCard';
import { PhotoCarousel } from '@/features/posts/PhotoCarousel';
import { ReportSheet } from '@/features/posts/ReportSheet';
import { formatRelativeTime } from '@/features/posts/time';
import { radius, spacing, useTheme } from '@/theme';

export default function FoundDetailScreen() {
  const { t } = useTranslation();
  const { id, fresh, fromMatch } = useLocalSearchParams<{
    id: string;
    fresh?: string;
    /** Opened from one of my alert's matches (alerts/[id]/matches). */
    fromMatch?: string;
  }>();
  const report = useFoundReport(id);
  const notFound =
    report.error instanceof ApiClientError &&
    (report.error.statusCode === 404 || report.error.code === 'FOUND_REPORT_NOT_FOUND');

  return (
    <>
      <Stack.Screen options={{ title: t('found.detail.title') }} />
      <Screen>
        {report.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : report.isError ? (
          notFound ? (
            <StateView
              kind="empty"
              title={t('errors.FOUND_REPORT_NOT_FOUND')}
              icon="help-circle-outline"
            />
          ) : (
            <StateView
              kind="error"
              title={t('found.detail.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void report.refetch()}
            />
          )
        ) : (
          <FoundDetail
            report={report.data}
            fresh={fresh === '1'}
            fromMatch={fromMatch === '1'}
            refreshing={report.isRefetching}
            onRefresh={() => void report.refetch()}
          />
        )}
      </Screen>
    </>
  );
}

type Sheet = 'reunited' | 'close' | 'report' | null;

function FoundDetail({
  report,
  fresh,
  fromMatch,
  refreshing,
  onRefresh,
}: {
  report: FoundReport;
  fresh: boolean;
  fromMatch: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const status = useSession((s) => s.status);
  const update = useUpdateFoundReport(report.id);
  const start = useStartConversation();
  const dismiss = useDismissFoundMatch(report.id);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [dismissId, setDismissId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);

  const isMine = report.isMine;
  const open = report.status === 'OPEN';
  // "Leva-o a um veterinário": only for my open report that no organization has taken in yet,
  // around its exact point (the reporter sees it). Right after sending it sits under the
  // immediate matches; on later visits at the end, after the actions (R10).
  const guidance =
    isMine && open && !report.heldAt ? (
      <View style={styles.block}>
        <FoundGuidanceCard point={report.location} custody={report.custody} />
      </View>
    ) : null;
  const closeSheet = () => setSheet(null);
  const errorText = (err: unknown) => {
    const generic = t('errors.INTERNAL_ERROR');
    const code = getErrorCode(err);
    return code ? t(`errors.${code}`, { defaultValue: generic }) : generic;
  };

  const foundRelative = formatRelativeTime(report.foundAt, new Date(), i18n.language, t);
  const foundAbsolute = formatDateTime(report.foundAt, i18n.language);

  const changeStatus = (next: 'REUNITED' | 'CLOSED') =>
    update.mutate(
      { status: next },
      {
        onSuccess: () => {
          closeSheet();
          setNotice({
            kind: 'success',
            text: t(next === 'REUNITED' ? 'found.detail.reunitedDone' : 'found.detail.closedDone'),
          });
        },
        onError: (err) => {
          closeSheet();
          setNotice({ kind: 'error', text: errorText(err) });
        },
      },
    );

  const contact = () => {
    if (status !== 'signedIn') {
      router.push('/(auth)/login');
      return;
    }
    start.mutate(
      { contextType: 'FOUND_REPORT', contextId: report.id },
      {
        onSuccess: (conversation) =>
          router.push({ pathname: '/chat/[id]', params: { id: conversation.id } }),
        onError: (err) => setNotice({ kind: 'error', text: errorText(err) }),
      },
    );
  };

  const onReport = () => {
    if (status !== 'signedIn') router.push('/(auth)/login');
    else setSheet('report');
  };

  const confirmDismiss = () => {
    if (!dismissId) return;
    dismiss.mutate(dismissId, {
      onSuccess: () => {
        setDismissId(null);
        setNotice({ kind: 'success', text: t('matches.dismissed') });
      },
      onError: () => {
        setDismissId(null);
        setNotice({ kind: 'error', text: t('matches.dismissError') });
      },
    });
  };

  return (
    <>
      {!isMine ? (
        <Stack.Screen
          options={{
            headerRight: () => (
              <IconButton
                icon="flag-outline"
                accessibilityLabel={t('found.detail.report')}
                onPress={onReport}
              />
            ),
          }}
        />
      ) : null}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {fresh && isMine ? (
          <View style={styles.block}>
            <ImmediateMatches reportId={report.id} onLongPress={setDismissId} />
          </View>
        ) : null}
        {fresh ? guidance : null}

        {report.photos.length > 0 ? (
          <PhotoCarousel photos={report.photos} width={width} hiRes />
        ) : null}

        <View style={styles.block}>
          <View style={styles.titleRow}>
            <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
              {t(`animals.species.${report.species}`)}
            </Text>
            <FoundStatusBadge status={report.status} />
          </View>
          <Text style={[styles.muted, { color: colors.muted }]}>
            {[
              t(`animals.size.${report.size}`),
              report.colors.map((c) => t(`animals.colors.${c}`)).join(', '),
              t(`animals.sex.${report.sex}`),
            ].join(' · ')}
          </Text>
          <UserName
            user={report.reporter}
            style={{ ...styles.muted, color: colors.muted }}
            numberOfLines={2}
            format={(name) => t('found.detail.reporterLine', { name })}
          />
          {report.heldAt && !isMine ? <HeldAtCard org={report.heldAt} /> : null}
          {notice ? <Notice kind={notice.kind} text={notice.text} /> : null}
        </View>

        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View accessible>
            <Text style={[styles.label, { color: colors.muted }]}>{t('found.detail.foundAt')}</Text>
            <Text style={[styles.value, { color: colors.text }]}>
              {foundAbsolute && foundAbsolute !== foundRelative
                ? t('found.detail.foundAtValue', { relative: foundRelative, date: foundAbsolute })
                : foundRelative}
            </Text>
          </View>
          <View accessible>
            <Text style={[styles.label, { color: colors.muted }]}>{t('found.detail.custody')}</Text>
            <Text style={[styles.value, { color: colors.text }]}>
              {t(`found.form.custody${report.custody}`)}
            </Text>
          </View>
          {report.note ? (
            <View accessible>
              <Text style={[styles.label, { color: colors.muted }]}>{t('found.form.note')}</Text>
              <Text style={[styles.value, { color: colors.text }]}>{report.note}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.block}>
          <StaticPointMap
            point={report.location}
            mapLabel={t('found.detail.mapLabel')}
            markerLabel={t('found.detail.marker')}
            note={report.approximate ? t('found.detail.approximateLocation') : undefined}
          />
          {fromMatch && !isMine && report.approximate ? (
            <Notice kind="info" text={t('found.detail.exactAfterChat')} />
          ) : null}
        </View>

        <View style={styles.block}>
          {isMine ? (
            <>
              <Button
                label={t('found.detail.matchesCount', { count: report.matchesCount })}
                variant={open ? 'primary' : 'secondary'}
                onPress={() =>
                  router.push({ pathname: '/found/[id]/matches', params: { id: report.id } })
                }
              />
              {open ? (
                <>
                  <Button
                    label={t('found.detail.markReunited')}
                    variant="secondary"
                    onPress={() => setSheet('reunited')}
                  />
                  <Button
                    label={t('found.detail.close')}
                    variant="secondary"
                    onPress={() => setSheet('close')}
                  />
                </>
              ) : null}
            </>
          ) : open ? (
            <Button
              label={t('found.detail.contactReporter')}
              onPress={contact}
              loading={start.isPending}
            />
          ) : null}
        </View>
        {fresh ? null : guidance}
      </ScrollView>

      <ActionSheet
        visible={sheet === 'reunited'}
        onClose={closeSheet}
        title={t('found.detail.reunitedTitle')}
        message={t('found.detail.reunitedBody')}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            label: t('found.detail.reunitedConfirm'),
            icon: 'checkmark-circle-outline',
            loading: update.isPending,
            onPress: () => changeStatus('REUNITED'),
          },
        ]}
      />

      <ActionSheet
        visible={sheet === 'close'}
        onClose={closeSheet}
        title={t('found.detail.closeTitle')}
        message={t('found.detail.closeBody')}
        cancelLabel={t('common.back')}
        actions={[
          {
            key: 'confirm',
            label: t('found.detail.closeConfirm'),
            icon: 'close-circle-outline',
            destructive: true,
            loading: update.isPending,
            onPress: () => changeStatus('CLOSED'),
          },
        ]}
      />

      <ActionSheet
        visible={dismissId !== null}
        onClose={() => setDismissId(null)}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'dismiss',
            label: t('matches.dismiss'),
            icon: 'close-circle-outline',
            destructive: true,
            loading: dismiss.isPending,
            onPress: confirmDismiss,
          },
        ]}
      />

      <ReportSheet
        visible={sheet === 'report'}
        onClose={closeSheet}
        target={{ targetType: 'FOUND_REPORT', targetId: report.id }}
        onResult={setNotice}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.md, paddingBottom: spacing.xl * 2, gap: spacing.md },
  block: { paddingHorizontal: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  name: { fontSize: 26, fontWeight: '800' },
  muted: { fontSize: 15, fontWeight: '400' },
  card: {
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  label: { fontSize: 13 },
  value: { fontSize: 16, lineHeight: 22 },
});
