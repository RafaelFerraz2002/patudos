import { type PublicUser } from '@patudos/shared';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { useBlockedUsers, useUnblockUser } from '@/features/animals/moderation';
import { Avatar } from '@/features/profile/Avatar';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export default function BlockedUsersScreen() {
  const { t } = useTranslation();
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();
  const [error, setError] = useState<string | null>(null);
  const items = blocked.data?.pages.flatMap((p) => p.items) ?? [];

  const onUnblock = (user: PublicUser) => {
    setError(null);
    unblock.mutate(user.id, {
      onError: () => setError(t('moderation.blocks.unblockError', { name: user.displayName })),
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: t('moderation.blocks.title') }} />
      <Screen>
        <FlatList
          data={items}
          keyExtractor={(u) => u.id}
          contentContainerStyle={[styles.content, items.length === 0 && styles.fill]}
          ListHeaderComponent={error ? <Notice kind="error" text={error} /> : null}
          renderItem={({ item }) => (
            <BlockedRow
              user={item}
              busy={unblock.isPending && unblock.variables === item.id}
              onUnblock={() => onUnblock(item)}
            />
          )}
          ListEmptyComponent={
            blocked.isPending ? (
              <StateView kind="loading" title={t('common.loading')} />
            ) : blocked.isError ? (
              <StateView
                kind="error"
                title={t('moderation.blocks.errorTitle')}
                actionLabel={t('common.retry')}
                onAction={() => void blocked.refetch()}
              />
            ) : (
              <StateView
                kind="empty"
                icon="ban-outline"
                title={t('moderation.blocks.emptyTitle')}
                body={t('moderation.blocks.emptyBody')}
              />
            )
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (blocked.hasNextPage && !blocked.isFetchingNextPage) void blocked.fetchNextPage();
          }}
          ListFooterComponent={
            blocked.hasNextPage ? (
              <Button
                label={t('moderation.blocks.loadMore')}
                variant="secondary"
                loading={blocked.isFetchingNextPage}
                onPress={() => void blocked.fetchNextPage()}
                style={styles.loadMore}
              />
            ) : null
          }
        />
      </Screen>
    </>
  );
}

function BlockedRow({
  user,
  busy,
  onUnblock,
}: {
  user: PublicUser;
  busy: boolean;
  onUnblock: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Avatar
        name={user.displayName}
        photo={user.avatar}
        size={44}
        accessibilityLabel={t('moderation.blocks.userLabel', { name: user.displayName })}
      />
      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
        {user.displayName}
      </Text>
      <Button
        label={t('moderation.blocks.unblock')}
        variant="secondary"
        loading={busy}
        onPress={onUnblock}
        accessibilityHint={t('moderation.blocks.unblockHint', { name: user.displayName })}
        style={styles.unblock}
      />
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
  unblock: { paddingHorizontal: spacing.md },
  loadMore: { marginTop: spacing.sm },
});
