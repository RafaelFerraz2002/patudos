import { type Match } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { isAccessDenied } from '@/features/matches/access';
import { MatchCard } from '@/features/matches/MatchCard';
import { flattenMatches, useAlertMatches, useDismissMatch } from '@/features/matches/queries';
import { spacing, useTheme } from '@/theme';

export default function AlertMatchesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useAlertMatches(id);
  const dismiss = useDismissMatch(id ?? '');
  const [selected, setSelected] = useState<Match | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const matches = flattenMatches(query.data);

  const loadMore = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [query]);

  const confirmDismiss = () => {
    if (!selected) return;
    dismiss.mutate(selected.id, {
      onSuccess: () => {
        setSelected(null);
        setNotice({ kind: 'success', text: t('matches.dismissed') });
      },
      onError: () => {
        setSelected(null);
        setNotice({ kind: 'error', text: t('matches.dismissError') });
      },
    });
  };

  let content;
  if (query.isPending) {
    content = <StateView kind="loading" title={t('common.loading')} />;
  } else if (query.isError && matches.length === 0 && isAccessDenied(query.error)) {
    content = <StateView kind="empty" icon="lock-closed-outline" title={t('matches.restricted')} />;
  } else if (query.isError && matches.length === 0) {
    content = (
      <StateView
        kind="error"
        title={t('matches.loadError')}
        actionLabel={t('common.retry')}
        onAction={() => void query.refetch()}
      />
    );
  } else {
    content = (
      <FlatList
        data={matches}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => (
          <MatchCard
            match={item}
            onPress={() =>
              router.push({
                pathname: '/found/[id]',
                params: { id: item.foundReportId, fromMatch: '1' },
              })
            }
            onDismiss={() => setSelected(item)}
          />
        )}
        ListHeaderComponent={notice ? <Notice kind={notice.kind} text={notice.text} /> : null}
        ListEmptyComponent={
          <StateView kind="empty" icon="search-outline" title={t('matches.empty')} />
        }
        contentContainerStyle={matches.length === 0 ? styles.emptyContent : styles.content}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching && !query.isFetchingNextPage}
            onRefresh={() => void query.refetch()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : null
        }
      />
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('matches.title') }} />
      <Screen>
        <View style={styles.fill}>{content}</View>
      </Screen>
      <ActionSheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? t('matches.score', { score: selected.score }) : undefined}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'open',
            label: t('matches.open'),
            icon: 'open-outline',
            onPress: () => {
              const target = selected;
              setSelected(null);
              if (target) {
                router.push({
                  pathname: '/found/[id]',
                  params: { id: target.foundReportId, fromMatch: '1' },
                });
              }
            },
          },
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
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.sm },
  emptyContent: { flexGrow: 1, padding: spacing.md },
  footer: { marginVertical: spacing.md },
});
