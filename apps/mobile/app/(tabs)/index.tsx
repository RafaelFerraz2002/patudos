import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StateView } from '@/components/ui/StateView';
import {
  type FeedTab,
  RADIUS_OPTIONS_KM,
  roundCoords,
  useFeedStore,
} from '@/features/feed/feed-store';
import { LocationCard } from '@/features/feed/LocationCard';
import { PostList } from '@/features/feed/PostList';
import { useFollowingFeed, useNearbyFeed } from '@/features/feed/queries';
import { useApproxLocation } from '@/features/feed/use-location';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';

export default function FeedScreen() {
  const { t } = useTranslation();
  const tab = useFeedStore((s) => s.tab);
  const setTab = useFeedStore((s) => s.setTab);
  const status = useSession((s) => s.status);
  // Keeps the session user loaded so cards can tell "my post" from other people's.
  useMe();

  const segments: { key: FeedTab; label: string }[] = [
    { key: 'following', label: t('social.feed.following') },
    { key: 'nearby', label: t('social.feed.nearby') },
  ];

  return (
    <Screen>
      {/* "Nova publicação" sits beside the tabs, not floating over the cards, so it never covers
          a card's "Ver publicação" or "…" menu (DES-12). */}
      <View style={styles.segmentWrap}>
        <View style={styles.segments}>
          <SegmentedControl
            segments={segments}
            value={tab}
            onChange={setTab}
            accessibilityLabel={t('social.feed.tabsLabel')}
          />
        </View>
        {status === 'signedIn' ? <NewPostButton /> : null}
      </View>
      {tab === 'following' ? <FollowingFeed /> : <NearbyFeed />}
    </Screen>
  );
}

function FollowingFeed() {
  const { t } = useTranslation();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const query = useFollowingFeed();

  if (status === 'loading') return <StateView kind="loading" title={t('common.loading')} />;

  if (status === 'signedOut') {
    return (
      <View style={styles.fill}>
        <StateView
          kind="empty"
          title={t('social.feed.signedOutTitle')}
          body={t('social.feed.signedOutBody')}
          icon="people-outline"
        />
        <View style={styles.ctaGroup}>
          <Button label={t('social.feed.signIn')} onPress={() => router.push('/(auth)/login')} />
        </View>
      </View>
    );
  }

  return (
    <PostList
      query={query}
      empty={
        <StateView
          kind="empty"
          title={t('social.feed.emptyFollowingTitle')}
          body={t('social.feed.emptyFollowingBody')}
          icon="images-outline"
        />
      }
    />
  );
}

function NearbyFeed() {
  const { t } = useTranslation();
  const coords = useFeedStore((s) => s.coords);
  const setCoords = useFeedStore((s) => s.setCoords);
  const radiusKm = useFeedStore((s) => s.radiusKm);
  const setRadiusKm = useFeedStore((s) => s.setRadiusKm);
  const location = useApproxLocation();
  const { request } = location;

  // Permission already granted in a previous session → locate silently; otherwise explain first.
  useEffect(() => {
    if (!coords) void request({ silent: true });
  }, [coords, request]);

  useEffect(() => {
    if (location.coords) setCoords(roundCoords(location.coords));
  }, [location.coords, setCoords]);

  const query = useNearbyFeed(coords ? { ...coords, radiusKm } : null);

  if (!coords) {
    return (
      <View style={styles.fill}>
        <LocationCard location={location} />
      </View>
    );
  }

  const header = (
    <View
      style={styles.radiusRow}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('social.feed.radius')}
    >
      {RADIUS_OPTIONS_KM.map((km) => (
        <Chip
          key={km}
          label={t('social.feed.radiusKm', { km })}
          selected={km === radiusKm}
          onPress={() => setRadiusKm(km)}
          accessibilityLabel={`${t('social.feed.radius')}: ${t('social.feed.radiusKm', { km })}`}
        />
      ))}
    </View>
  );

  return (
    <PostList
      query={query}
      header={header}
      showDistance
      empty={
        <StateView
          kind="empty"
          title={t('social.feed.emptyNearbyTitle')}
          body={t('social.feed.emptyNearbyBody', { km: radiusKm })}
          icon="navigate-outline"
        />
      }
    />
  );
}

function NewPostButton() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID="feed-new-post"
      accessibilityRole="button"
      accessibilityLabel={t('social.feed.newPost')}
      onPress={() => router.push('/posts/new')}
      hitSlop={4}
      style={({ pressed }) => [
        styles.newPost,
        { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Ionicons name="add" size={28} color={colors.onPrimary} accessibilityElementsHidden />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  segmentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  segments: { flex: 1 },
  ctaGroup: { padding: spacing.md, paddingBottom: spacing.xl },
  radiusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  newPost: {
    width: MIN_TOUCH + 4,
    height: MIN_TOUCH + 4,
    borderRadius: (MIN_TOUCH + 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
