import { type Post } from '@patudos/shared';
import { type UseInfiniteQueryResult } from '@tanstack/react-query';
import { type ReactElement, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  type FlatListProps,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { StateView } from '@/components/ui/StateView';
import { PostCard } from '@/features/posts/PostCard';
import { spacing, useTheme } from '@/theme';
import { flattenPosts, type PostFeedData } from './queries';

interface Props {
  query: UseInfiniteQueryResult<PostFeedData>;
  /** Rendered when the first page is empty. */
  empty: ReactElement;
  /** Sticky content above the posts (radius chips, for instance). */
  header?: ReactElement;
  showDistance?: boolean;
  /** Scroll events (the feed hides its "+" button while scrolling down). */
  onScroll?: FlatListProps<Post>['onScroll'];
}

/** Infinite list of PostCards with pull-to-refresh, end-reached paging and all three states. */
export function PostList({ query, empty, header, showDistance, onScroll }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const posts = flattenPosts(query.data);

  const loadMore = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [query]);

  const renderItem = useCallback(
    ({ item }: { item: Post }) => (
      <PostCard post={item} variant="feed" showDistance={showDistance} />
    ),
    [showDistance],
  );

  if (query.isPending) {
    return (
      <View style={styles.fill}>
        {header}
        <StateView kind="loading" title={t('common.loading')} />
      </View>
    );
  }

  if (query.isError && posts.length === 0) {
    return (
      <View style={styles.fill}>
        {header}
        <StateView
          kind="error"
          title={t('social.feed.loadErrorTitle')}
          actionLabel={t('common.retry')}
          onAction={() => void query.refetch()}
        />
      </View>
    );
  }

  return (
    <FlatList
      data={posts}
      keyExtractor={(post) => post.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      contentContainerStyle={posts.length === 0 ? styles.emptyContent : styles.content}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      onScroll={onScroll}
      scrollEventThrottle={32}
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
          <ActivityIndicator
            style={styles.footer}
            color={colors.primary}
            accessibilityLabel={t('social.feed.loadingMore')}
          />
        ) : null
      }
      removeClippedSubviews
      initialNumToRender={3}
      windowSize={5}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingBottom: spacing.xl * 3 },
  emptyContent: { flexGrow: 1 },
  footer: { paddingVertical: spacing.lg },
});
