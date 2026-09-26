import { Stack, useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { ConversationRow } from '@/features/chat/ConversationRow';
import { flattenConversations, useConversations } from '@/features/chat/queries';
import { spacing, useTheme } from '@/theme';

export default function ChatListScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const meId = useSession((s) => s.user?.id);
  const focused = useIsFocused();
  const query = useConversations(focused);
  const conversations = flattenConversations(query.data);
  const { refetch } = query;

  // Coming back from a conversation: refresh unread counts at once instead of waiting 8 s.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refetch();
    }, [refetch]),
  );

  const loadMore = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [query]);

  let content;
  if (status === 'signedOut') {
    content = (
      <StateView
        kind="empty"
        title={t('chat.empty')}
        icon="person-circle-outline"
        actionLabel={t('social.feed.signIn')}
        onAction={() => router.push('/(auth)/login')}
      />
    );
  } else if (status === 'loading' || query.isPending) {
    content = <StateView kind="loading" title={t('common.loading')} />;
  } else if (query.isError && conversations.length === 0) {
    content = (
      <StateView
        kind="error"
        title={t('chat.loadError')}
        actionLabel={t('common.retry')}
        onAction={() => void query.refetch()}
      />
    );
  } else {
    content = (
      <FlatList
        data={conversations}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <ConversationRow
            conversation={item}
            meId={meId}
            onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          <StateView
            kind="empty"
            icon="chatbubbles-outline"
            title={t('chat.empty')}
            body={t('chat.emptyBody')}
          />
        }
        contentContainerStyle={conversations.length === 0 ? styles.emptyContent : styles.content}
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
      <Stack.Screen options={{ title: t('chat.title') }} />
      <Screen>
        <View style={styles.fill}>{content}</View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.sm },
  emptyContent: { flexGrow: 1, padding: spacing.md },
  footer: { marginVertical: spacing.md },
});
