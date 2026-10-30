import { ORGANIZATION_VERIFICATION_STATUS } from '@patudos/shared';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';
import { type OrganizationStatus } from '@/api/admin';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StateView } from '@/components/ui/StateView';
import { AdminGate } from '@/features/admin/AdminGate';
import { OrganizationReviewCard } from '@/features/organizations/OrganizationReviewCard';
import { useAdminOrganizations } from '@/features/organizations/queries';
import { spacing } from '@/theme';

const TAB_LABEL: Record<OrganizationStatus, string> = {
  PENDING: 'org.admin.tabPending',
  VERIFIED: 'org.admin.tabVerified',
  REJECTED: 'org.admin.tabRejected',
};

/** Admin queue of organization requests: Em análise / Verificadas / Rejeitadas. */
export default function AdminOrganizationsScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('org.admin.title') }} />
      <Screen>
        <AdminGate>{() => <OrganizationQueue />}</AdminGate>
      </Screen>
    </>
  );
}

function OrganizationQueue() {
  const { t } = useTranslation();
  const router = useRouter();
  const [status, setStatus] = useState<OrganizationStatus>('PENDING');
  const list = useAdminOrganizations(status);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <FlatList
      data={items}
      keyExtractor={(o) => o.id}
      contentContainerStyle={[styles.content, items.length === 0 && styles.fill]}
      ListHeaderComponent={
        <View style={styles.header}>
          <SegmentedControl
            testID="org-queue"
            segments={ORGANIZATION_VERIFICATION_STATUS.map((key) => ({
              key,
              label: t(TAB_LABEL[key]),
            }))}
            value={status}
            onChange={setStatus}
            accessibilityLabel={t('org.admin.title')}
          />
        </View>
      }
      ListEmptyComponent={
        list.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : list.isError ? (
          <StateView
            kind="error"
            title={t('org.admin.loadError')}
            actionLabel={t('common.retry')}
            onAction={() => void list.refetch()}
          />
        ) : (
          <StateView kind="empty" icon="business-outline" title={t('org.admin.empty')} />
        )
      }
      renderItem={({ item }) => (
        <OrganizationReviewCard
          org={item}
          onPress={() =>
            router.push({ pathname: '/admin/organizations/[id]', params: { id: item.id } })
          }
        />
      )}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
      }}
      ListFooterComponent={
        list.isFetchingNextPage ? <StateView kind="loading" title={t('common.loading')} /> : null
      }
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => void list.refetch()}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  fill: { flexGrow: 1 },
  header: { marginBottom: spacing.xs },
});
