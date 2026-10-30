import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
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
import { nextFabHidden } from '@/features/feed/fab-visibility';
import { LocationCard } from '@/features/feed/LocationCard';
import { PostList } from '@/features/feed/PostList';
import { useFollowingFeed, useNearbyFeed } from '@/features/feed/queries';
import { useApproxLocation } from '@/features/feed/use-location';
import { spacing, useTheme } from '@/theme';

const FAB_SIZE = 56;
const FAB_HIDE_OFFSET = FAB_SIZE + spacing.md * 2;

type ScrollHandler = (e: NativeSyntheticEvent<NativeScrollEvent>) => void;

export default function FeedScreen() {
  const { t } = useTranslation();
  const tab = useFeedStore((s) => s.tab);
  const setTab = useFeedStore((s) => s.setTab);
  const status = useSession((s) => s.status);
  // Keeps the session user loaded so cards can tell "my post" from other people's.
  useMe();

  // The "+" hides while scrolling down so it never covers a card's actions (DES-12).
  const [fabHidden, setFabHidden] = useState(false);
  const lastY = useRef(0);
  const onScroll = useCallback<ScrollHandler>((e) => {
    const y = e.nativeEvent.contentOffset.y;
    setFabHidden((hidden) => {
      const next = nextFabHidden({ lastY: lastY.current, y, hidden });
      if (next !== hidden || Math.abs(y - lastY.current) > 8 || y <= 0) lastY.current = y;
      return next;
    });
  }, []);

  const segments: { key: FeedTab; label: string }[] = [
    { key: 'following', label: t('social.feed.following') },
    { key: 'nearby', label: t('social.feed.nearby') },
  ];

  return (
    <Screen>
      <View style={styles.segmentWrap}>
        <SegmentedControl
          segments={segments}
          value={tab}
          onChange={setTab}
          accessibilityLabel={t('social.feed.tabsLabel')}
        />
      </View>
      {tab === 'following' ? (
        <FollowingFeed onScroll={onScroll} />
      ) : (
        <NearbyFeed onScroll={onScroll} />
      )}
      {status === 'signedIn' ? <NewPostFab hidden={fabHidden} /> : null}
    </Screen>
  );
}

function FollowingFeed({ onScroll }: { onScroll: ScrollHandler }) {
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
      onScroll={onScroll}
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

function NearbyFeed({ onScroll }: { onScroll: ScrollHandler }) {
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
      onScroll={onScroll}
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

function NewPostFab({ hidden }: { hidden: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const [offset] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(offset, {
      toValue: hidden ? FAB_HIDE_OFFSET : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [hidden, offset]);
  return (
    <Animated.View
      style={[
        styles.fabWrap,
        {
          transform: [{ translateY: offset }],
          // Fades as it slides, so no sliver is left above the tab bar.
          opacity: offset.interpolate({ inputRange: [0, FAB_HIDE_OFFSET], outputRange: [1, 0] }),
        },
      ]}
      pointerEvents={hidden ? 'none' : 'box-none'}
    >
      <Pressable
        testID="feed-new-post"
        accessibilityRole="button"
        accessibilityLabel={t('social.feed.newPost')}
        onPress={() => router.push('/posts/new')}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Ionicons name="add" size={30} color={colors.onPrimary} accessibilityElementsHidden />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  segmentWrap: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  ctaGroup: { padding: spacing.md, paddingBottom: spacing.xl },
  radiusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  fabWrap: { position: 'absolute', right: spacing.md, bottom: spacing.md },
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
});
