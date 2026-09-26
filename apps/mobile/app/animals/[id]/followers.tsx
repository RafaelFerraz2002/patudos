import { type PublicUser } from '@patudos/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { useAnimalFollowers } from '@/features/animals/posts-grid-queries';
import { Avatar } from '@/features/profile/Avatar';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export default function FollowersScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const followers = useAnimalFollowers(id);
  const items = followers.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <Stack.Screen options={{ title: t('animals.profile.followersTitle') }} />
      <Screen>
        <FlatList
          data={items}
          keyExtractor={(u) => u.id}
          contentContainerStyle={[styles.content, items.length === 0 && styles.fill]}
          renderItem={({ item }) => <FollowerRow user={item} />}
          ListEmptyComponent={
            followers.isPending ? (
              <StateView kind="loading" title={t('common.loading')} />
            ) : followers.isError ? (
              <StateView
                kind="error"
                title={t('animals.profile.followersErrorTitle')}
                actionLabel={t('common.retry')}
                onAction={() => void followers.refetch()}
              />
            ) : (
              <StateView
                kind="empty"
                icon="people-outline"
                title={t('animals.profile.followersEmptyTitle')}
                body={t('animals.profile.followersEmptyBody')}
              />
            )
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (followers.hasNextPage && !followers.isFetchingNextPage) {
              void followers.fetchNextPage();
            }
          }}
          ListFooterComponent={
            followers.hasNextPage ? (
              <Button
                label={t('animals.profile.loadMore')}
                variant="secondary"
                loading={followers.isFetchingNextPage}
                onPress={() => void followers.fetchNextPage()}
                style={styles.loadMore}
              />
            ) : null
          }
        />
      </Screen>
    </>
  );
}

function FollowerRow({ user }: { user: PublicUser }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={t('animals.profile.followerLabel', { name: user.displayName })}
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Avatar
        name={user.displayName}
        photo={user.avatar}
        size={44}
        accessibilityLabel={user.displayName}
      />
      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
        {user.displayName}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  fill: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH + 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  name: { flex: 1, fontSize: 16, fontWeight: '600' },
  loadMore: { marginTop: spacing.sm },
});
