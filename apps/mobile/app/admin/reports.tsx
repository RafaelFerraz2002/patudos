import { REPORT_STATUSES } from '@patudos/shared';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';
import { type ReportStatus } from '@/api/admin';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StateView } from '@/components/ui/StateView';
import { useAdminReports, useResolveReport } from '@/features/admin/queries';
import { type ReportAction, resolveErrorKey } from '@/features/admin/report-actions';
import { ReportCard } from '@/features/admin/ReportCard';
import { spacing } from '@/theme';

export default function AdminReportsScreen() {
  const { t } = useTranslation();
  const status = useSession((s) => s.status);
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const user = me.data ?? sessionUser;

  let body: React.ReactNode;
  if (status === 'loading' || (status === 'signedIn' && !user && me.isPending)) {
    body = <StateView kind="loading" title={t('common.loading')} />;
  } else if (user?.role !== 'ADMIN') {
    body = (
      <StateView
        kind="error"
        icon="lock-closed-outline"
        title={t('moderation.admin.forbiddenTitle')}
        body={t('moderation.admin.forbiddenBody')}
      />
    );
  } else {
    body = <ReportsList />;
  }

  return (
    <>
      <Stack.Screen options={{ title: t('moderation.admin.title') }} />
      <Screen>{body}</Screen>
    </>
  );
}

function ReportsList() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<ReportStatus>('OPEN');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const reports = useAdminReports(filter);
  const resolve = useResolveReport();

  const items = reports.data?.pages.flatMap((p) => p.items) ?? [];
  const segments = REPORT_STATUSES.map((s) => ({
    key: s,
    label: t(`moderation.admin.filters.${s}`),
  }));

  const onResolve = async (id: string, action: ReportAction, note: string | undefined) => {
    setSuccess(null);
    setFailed(null);
    try {
      await resolve.mutateAsync({ id, body: note ? { action, note } : { action } });
      setSuccess(t(`moderation.admin.resolved.${action}`));
      setExpandedId(null);
    } catch (err) {
      setFailed({ id, message: t(resolveErrorKey(err)) });
    }
  };

  return (
    <FlatList
      data={items}
      keyExtractor={(r) => r.id}
      contentContainerStyle={[styles.content, items.length === 0 && styles.fill]}
      ListHeaderComponent={
        <View style={styles.header}>
          <SegmentedControl
            segments={segments}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setExpandedId(null);
              setSuccess(null);
              setFailed(null);
            }}
            accessibilityLabel={t('moderation.admin.filtersLabel')}
          />
          {success ? <Notice kind="success" text={success} /> : null}
        </View>
      }
      ListEmptyComponent={
        reports.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : reports.isError ? (
          <StateView
            kind="error"
            title={t('moderation.admin.errorTitle')}
            actionLabel={t('common.retry')}
            onAction={() => void reports.refetch()}
          />
        ) : (
          <StateView
            kind="empty"
            icon="shield-checkmark-outline"
            title={t('moderation.admin.emptyTitle')}
            body={t('moderation.admin.emptyBody')}
          />
        )
      }
      renderItem={({ item }) => (
        <ReportCard
          report={item}
          expanded={expandedId === item.id}
          onToggle={() => setExpandedId((cur) => (cur === item.id ? null : item.id))}
          onResolve={(action, note) => onResolve(item.id, action, note)}
          resolving={resolve.isPending && resolve.variables?.id === item.id}
          error={failed?.id === item.id ? failed.message : null}
        />
      )}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (reports.hasNextPage && !reports.isFetchingNextPage) void reports.fetchNextPage();
      }}
      ListFooterComponent={
        reports.isFetchingNextPage ? (
          <StateView kind="loading" title={t('moderation.admin.loadMore')} />
        ) : null
      }
      refreshing={reports.isRefetching && !reports.isFetchingNextPage}
      onRefresh={() => void reports.refetch()}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  fill: { flexGrow: 1 },
  header: { gap: spacing.sm, marginBottom: spacing.xs },
});
