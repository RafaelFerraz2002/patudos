import { type Notification } from '@patudos/shared';
import { Stack, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet } from 'react-native';
import { useSession } from '@/auth/session-store';
import { IconButton } from '@/components/ui/IconButton';
import { StateView } from '@/components/ui/StateView';
import { routeForNotification } from '@/notifications/handle-notification';
import { spacing, useTheme } from '@/theme';
import { NotificationRow } from './NotificationRow';
import { flattenNotifications, useMarkRead, useNotifications, useUnreadCount } from './queries';

/** In-app inbox: newest first, tap to open (and mark read), "mark all as read" in the header. */
export function NotificationsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const query = useNotifications();
  const unread = useUnreadCount().data?.unreadCount ?? 0;
  const markRead = useMarkRead();
  const items = flattenNotifications(query.data);

  const open = (n: Notification) => {
    if (n.readAt === null) markRead.mutate([n.id]);
    const href = routeForNotification({ ...n.payload, type: n.type });
    if (href) router.push(href);
  };

  const loadMore = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [query]);

  const header = (
    <Stack.Screen
      options={{
        title: t('notifications.title'),
        headerRight:
          status === 'signedIn' && unread > 0
            ? () => (
                <IconButton
                  icon="checkmark-done-outline"
                  accessibilityLabel={t('notifications.markAllRead')}
                  onPress={() => markRead.mutate(undefined)}
                  disabled={markRead.isPending}
                />
              )
            : undefined,
      }}
    />
  );

  let content;
  if (status === 'signedOut') {
    content = (
      <StateView
        kind="empty"
        icon="notifications-outline"
        title={t('notifications.title')}
        body={t('notifications.signIn')}
        actionLabel={t('social.feed.signIn')}
        onAction={() => router.push('/(auth)/login')}
      />
    );
  } else if (status === 'loading' || query.isPending) {
    content = <StateView kind="loading" title={t('common.loading')} />;
  } else if (query.isError && items.length === 0) {
    content = (
      <StateView
        kind="error"
        title={t('notifications.loadError')}
        actionLabel={t('common.retry')}
        onAction={() => void query.refetch()}
      />
    );
  } else {
    content = (
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => (
          <NotificationRow notification={item} onPress={() => open(item)} />
        )}
        ListEmptyComponent={
          <StateView
            kind="empty"
            icon="notifications-outline"
            title={t('notifications.empty')}
            body={t('notifications.emptyBody')}
          />
        }
        contentContainerStyle={items.length === 0 ? styles.emptyContent : styles.content}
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
      {header}
      {content}
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.sm },
  emptyContent: { flexGrow: 1, padding: spacing.md },
  footer: { marginVertical: spacing.md },
});
