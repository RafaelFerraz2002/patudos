import { type QrInfo, type QrScan } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { useMyAlerts } from '@/features/alerts/queries';
import { useAnimal } from '@/features/animals/queries';
import { getErrorCode } from '@/features/auth/error-message';
import { useOpenConversation } from '@/features/chat/use-open-conversation';
import { QrPreview } from '@/features/qr/QrPreview';
import { useQrInfo, useQrScans } from '@/features/qr/queries';
import { ScanRow } from '@/features/qr/ScanRow';
import { useQrActions } from '@/features/qr/use-qr-actions';
import { spacing, useTheme } from '@/theme';

export default function AnimalQrScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const info = useQrInfo(id);
  const notFound =
    info.error instanceof ApiClientError &&
    (info.error.statusCode === 404 || info.error.code === 'ANIMAL_NOT_FOUND');

  return (
    <>
      <Stack.Screen options={{ title: t('qr.title') }} />
      <Screen>
        {status === 'signedOut' ? (
          // The query is disabled without a session: never spin forever.
          <StateView
            kind="empty"
            icon="person-circle-outline"
            title={t('profile.emptyTitle')}
            body={t('profile.emptyBody')}
            actionLabel={t('auth.profile.signIn')}
            onAction={() =>
              router.push({ pathname: '/(auth)/login', params: { redirect: `/animals/${id}/qr` } })
            }
          />
        ) : info.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : info.isError ? (
          notFound ? (
            <StateView
              kind="empty"
              icon="help-circle-outline"
              title={t('animals.detail.notFoundTitle')}
              body={t('animals.detail.notFoundBody')}
            />
          ) : (
            <StateView
              kind="error"
              title={t('qr.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void info.refetch()}
            />
          )
        ) : (
          <QrContent animalId={id} info={info.data} onRefreshInfo={() => void info.refetch()} />
        )}
      </Screen>
    </>
  );
}

function QrContent({
  animalId,
  info,
  onRefreshInfo,
}: {
  animalId: string;
  info: QrInfo;
  onRefreshInfo: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const animal = useAnimal(animalId);
  const name = animal.data?.name ?? '';
  const scans = useQrScans(animalId);
  const actions = useQrActions(animalId, info);
  const [confirming, setConfirming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chat = useOpenConversation((err) => {
    const generic = t('errors.INTERNAL_ERROR');
    const code = getErrorCode(err);
    setChatError(code ? t(`errors.${code}`, { defaultValue: generic }) : generic);
  });
  const myAlerts = useMyAlerts('ACTIVE');
  const activeAlert = myAlerts.data?.find((alert) => alert.animal.id === animalId);
  const items: QrScan[] = scans.data?.pages.flatMap((page) => page.items) ?? [];

  const openAlert = activeAlert
    ? () => router.push({ pathname: '/alerts/[id]', params: { id: activeAlert.id } })
    : undefined;

  const header = (
    <View style={styles.header}>
      <Text style={[styles.subtitle, { color: colors.text }]} accessibilityRole="header">
        {t('qr.subtitle', { name })}
      </Text>
      <Text style={[styles.explain, { color: colors.muted }]}>{t('qr.explain', { name })}</Text>
      <QrPreview
        animalId={animalId}
        animalName={name}
        info={info}
        onShareLink={() => void actions.shareLink()}
      />
      {actions.notice ? <Notice kind={actions.notice.kind} text={actions.notice.text} /> : null}
      {chatError ? <Notice kind="error" text={chatError} /> : null}
      <Button
        testID="qr-share-pdf"
        label={t('qr.share')}
        onPress={actions.shareTag}
        loading={actions.shareTagPending}
      />
      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {info.scansCount > 0
          ? `${t('qr.scans')} · ${t('qr.scansCount', { count: info.scansCount })}`
          : t('qr.scans')}
      </Text>
    </View>
  );

  const empty = scans.isPending ? (
    <StateView kind="loading" title={t('common.loading')} />
  ) : scans.isError ? (
    <StateView
      kind="error"
      title={t('qr.scansError')}
      actionLabel={t('common.retry')}
      onAction={() => void scans.refetch()}
    />
  ) : (
    <StateView
      kind="empty"
      icon="qr-code-outline"
      title={t('qr.scansEmpty')}
      body={t('qr.scansEmptyBody')}
    />
  );

  return (
    <>
      <FlatList
        data={items}
        keyExtractor={(scan) => scan.id}
        renderItem={({ item }) => (
          <ScanRow
            scan={item}
            animalName={name}
            onOpenAlert={item.sightingId ? openAlert : undefined}
            onMessage={() => {
              setChatError(null);
              chat.open({ contextType: 'QR_SCAN', contextId: item.id });
            }}
            messagePending={chat.pendingId === item.id}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          <View style={styles.footer}>
            {scans.hasNextPage ? (
              <Button
                label={t('animals.profile.loadMore')}
                variant="secondary"
                onPress={() => void scans.fetchNextPage()}
                loading={scans.isFetchingNextPage}
              />
            ) : null}
            {/* Invalidates every printed tag (decision 37): kept apart, at the end, in red. */}
            <View style={[styles.danger, { borderTopColor: colors.border }]}>
              <Text style={[styles.explain, { color: colors.muted }]}>
                {t('qr.regenerateHint')}
              </Text>
              <Button
                testID="qr-regenerate"
                label={t('qr.regenerate')}
                variant="danger"
                onPress={() => setConfirming(true)}
                disabled={actions.regeneratePending}
              />
            </View>
          </View>
        }
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={scans.isRefetching && !scans.isFetchingNextPage}
            onRefresh={() => {
              onRefreshInfo();
              void scans.refetch();
            }}
          />
        }
      />
      <ActionSheet
        visible={confirming}
        onClose={() => setConfirming(false)}
        title={t('qr.regenerateTitle')}
        message={t('qr.regenerateBody')}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            testID: 'qr-regenerate-confirm',
            label: t('qr.regenerateConfirm'),
            icon: 'refresh-outline',
            destructive: true,
            loading: actions.regeneratePending,
            onPress: () => actions.regenerate(() => setConfirming(false)),
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2, gap: spacing.md },
  header: { gap: spacing.md },
  subtitle: { fontSize: 20, fontWeight: '700' },
  explain: { fontSize: 15, lineHeight: 21 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: spacing.sm },
  footer: { gap: spacing.md },
  danger: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
});
