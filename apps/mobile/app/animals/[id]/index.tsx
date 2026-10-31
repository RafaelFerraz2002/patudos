import { Ionicons } from '@expo/vector-icons';
import { type Photo } from '@patudos/shared';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { type Animal } from '@/api/animals';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { ButtonRow } from '@/components/ui/ButtonRow';
import { Notice } from '@/components/ui/Notice';
import { PostGrid } from '@/components/ui/PostGrid';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StateView } from '@/components/ui/StateView';
import { computeAge } from '@/features/animals/age';
import { AnimalModerationMenu } from '@/features/animals/AnimalModerationMenu';
import { describeFollowError, useToggleFollow } from '@/features/animals/follow';
import { breedName } from '@/features/animals/labels';
import { MissingBanner } from '@/features/animals/MissingBanner';
import { sexContext } from '@/i18n/sex-context';
import { chunkRows, toGridItems } from '@/features/animals/posts-grid';
import { useAnimalPosts } from '@/features/animals/posts-grid-queries';
import { useAnimal, useDeleteAnimal } from '@/features/animals/queries';
import { getErrorCode } from '@/features/auth/error-message';
import { HealthTab } from '@/features/health/HealthTab';
import { useQrInfo } from '@/features/qr/queries';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { UserName } from '@/components/ui/UserName';

export default function AnimalDetailScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const animal = useAnimal(id);
  const notFound =
    animal.error instanceof ApiClientError &&
    (animal.error.statusCode === 404 || animal.error.code === 'ANIMAL_NOT_FOUND');

  return (
    <>
      <Stack.Screen options={{ title: animal.data?.name ?? t('app.name') }} />
      <Screen>
        {animal.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : animal.isError ? (
          notFound ? (
            <StateView
              kind="empty"
              title={t('animals.detail.notFoundTitle')}
              body={t('animals.detail.notFoundBody')}
              icon="help-circle-outline"
            />
          ) : (
            <StateView
              kind="error"
              title={t('animals.detail.loadErrorTitle')}
              actionLabel={t('common.retry')}
              onAction={() => void animal.refetch()}
            />
          )
        ) : (
          <AnimalDetail animal={animal.data} />
        )}
      </Screen>
    </>
  );
}

type AnimalTab = 'profile' | 'health';

function AnimalDetail({ animal }: { animal: Animal }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const me = useMe();
  const isOwner = animal.qrToken !== undefined || me.data?.id === animal.owner.id;
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  // "Perfil | Saúde" lives in the URL (?tab=health): the HEALTH_REMINDER push opens it, and
  // coming back from the entry form lands on it again (R12). Only the owner has the tabs.
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const tab: AnimalTab = isOwner && tabParam === 'health' ? 'health' : 'profile';
  // Arriving on "Saúde" (reminder push, profile card): the photo is scrolled away so the tabs and
  // what is due are in view. Kept there while the tab's content loads (the page is too short to
  // scroll at first), until the user scrolls or changes tab.
  const scrollRef = useRef<ScrollView>(null);
  const pinTabs = useRef(tabParam === 'health');
  const headerY = useRef<number | null>(null);
  const tabsY = useRef<number | null>(null);
  const pin = () => {
    if (!pinTabs.current || headerY.current === null || tabsY.current === null) return;
    scrollRef.current?.scrollTo({
      y: Math.max(0, headerY.current + tabsY.current - spacing.sm),
      animated: false,
    });
  };
  const setTab = (next: AnimalTab) => {
    pinTabs.current = false;
    router.setParams({ tab: next === 'health' ? next : undefined });
  };

  const age = computeAge(animal.birthDate, animal.birthPrecision);
  const rows: { label: string; value: string }[] = [
    {
      label: t('animals.detail.breed'),
      value: [
        t(`animals.species.${animal.species}`),
        animal.breed ? breedName(animal.breed, i18n.language) : t('animals.section.noBreed'),
      ].join(' · '),
    },
    { label: t('animals.detail.sex'), value: t(`animals.sex.${animal.sex}`) },
    { label: t('animals.detail.size'), value: t(`animals.size.${animal.size}`) },
    {
      label: t('animals.detail.age'),
      value: age ? t(`animals.age.${age.unit}`, { count: age.count }) : t('animals.age.unknown'),
    },
    {
      label: t('animals.detail.colors'),
      value: animal.colors.map((c) => t(`animals.colors.${c}`)).join(', '),
    },
    ...(animal.distinctiveMarks
      ? [{ label: t('animals.detail.marks'), value: animal.distinctiveMarks }]
      : []),
    {
      label: t('animals.detail.neutered', { context: sexContext(animal.sex) }),
      value:
        animal.neutered === null
          ? t('animals.neutered.unknown')
          : animal.neutered
            ? t('animals.neutered.yes')
            : t('animals.neutered.no'),
    },
  ];

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.content}
      onContentSizeChange={pin}
      onScrollBeginDrag={() => {
        pinTabs.current = false;
      }}
    >
      <Gallery photos={animal.photos} name={animal.name} />

      <View
        style={styles.headerBlock}
        onLayout={(e) => {
          headerY.current = e.nativeEvent.layout.y;
          pin();
        }}
      >
        <View style={styles.nameRow}>
          <View style={styles.nameText}>
            <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
              {animal.name}
            </Text>
            <UserName
              user={animal.owner}
              format={(name) => t('animals.detail.ownerLine', { name })}
              style={{ ...styles.owner, fontWeight: '400', color: colors.muted }}
              numberOfLines={2}
            />
          </View>
          {!isOwner ? (
            <AnimalModerationMenu
              animal={animal}
              onReported={(text) => setNotice({ kind: 'success', text })}
              onBlocked={() => {
                if (router.canGoBack()) router.back();
                else router.replace('/(tabs)');
              }}
            />
          ) : null}
        </View>
        {animal.activeAlert ? (
          // Lost right now: impossible to miss, for everyone, right under the name.
          <MissingBanner
            alert={animal.activeAlert}
            animalName={animal.name}
            sex={animal.sex}
            isOwner={isOwner}
          />
        ) : null}
        {!isOwner ? (
          <FollowButton animal={animal} onError={(text) => setNotice({ kind: 'error', text })} />
        ) : null}
        {notice ? <Notice kind={notice.kind} text={notice.text} /> : null}
        {isOwner ? (
          <View
            onLayout={(e) => {
              tabsY.current = e.nativeEvent.layout.y;
              pin();
            }}
          >
            <SegmentedControl
              segments={[
                { key: 'profile', label: t('health.profileTab') },
                { key: 'health', label: t('health.tab') },
              ]}
              value={tab}
              onChange={setTab}
              accessibilityLabel={t('health.tabsLabel', { name: animal.name })}
              testID="animal-tab"
            />
          </View>
        ) : null}
      </View>

      {tab === 'health' ? (
        <HealthTab animal={animal} lost={Boolean(animal.activeAlert)} />
      ) : (
        <ProfileSections
          animal={animal}
          isOwner={isOwner}
          rows={rows}
          onEdit={() => router.push(`/animals/${animal.id}/edit`)}
        />
      )}
    </ScrollView>
  );
}

/** "Perfil": numbers, details, "Desapareceu?", collar QR, the owner's panel and the posts. */
function ProfileSections({
  animal,
  isOwner,
  rows,
  onEdit,
}: {
  animal: Animal;
  isOwner: boolean;
  rows: { label: string; value: string }[];
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <>
      <View style={styles.stats}>
        <Stat
          value={animal.followersCount}
          label={t('animals.detail.followers')}
          accessibilityHint={t('animals.profile.followersLink', { name: animal.name })}
          onPress={() =>
            router.push({ pathname: '/animals/[id]/followers', params: { id: animal.id } })
          }
        />
        <Stat value={animal.postsCount} label={t('animals.detail.posts')} />
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {rows.map((row, index) => (
          <View
            key={row.label}
            style={[
              styles.row,
              index > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.border,
              },
            ]}
            accessible
            accessibilityLabel={`${row.label}: ${row.value}`}
          >
            <Text style={[styles.rowLabel, { color: colors.muted }]}>{row.label}</Text>
            <Text style={[styles.rowValue, { color: colors.text }]}>{row.value}</Text>
          </View>
        ))}
      </View>

      {isOwner && !animal.activeAlert ? <LostAlertEntry animalId={animal.id} /> : null}

      {isOwner ? <QrEntry animalId={animal.id} /> : null}

      {isOwner ? <OwnerPanel animal={animal} onEdit={onEdit} /> : null}

      <PostsSection animalId={animal.id} />
    </>
  );
}

/** Owner, not lost: "Desapareceu?" → the alert form (an ACTIVE alert shows MissingBanner). */
function LostAlertEntry({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View style={styles.lostEntry}>
      <Button
        label={t('lostFound.lostCta')}
        variant="secondary"
        onPress={() => router.push({ pathname: '/alerts/new', params: { animalId } })}
      />
    </View>
  );
}

/** Owner: "Coleira QR" → the QR screen, with the number of scans so far. */
function QrEntry({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const qr = useQrInfo(animalId);
  const count = qr.data?.scansCount ?? 0;
  const label = count > 0 ? `${t('qr.title')}, ${t('qr.scansCount', { count })}` : t('qr.title');

  return (
    <Pressable
      testID="animal-qr-entry"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push({ pathname: '/animals/[id]/qr', params: { id: animalId } })}
      style={({ pressed }) => [
        styles.card,
        styles.qrEntry,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons
        name="qr-code-outline"
        size={24}
        color={colors.primary}
        accessibilityElementsHidden
      />
      <Text style={[styles.qrLabel, { color: colors.text }]}>{t('qr.title')}</Text>
      {count > 0 ? (
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Text style={[styles.badgeText, { color: colors.onPrimary }]}>{count}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessibilityElementsHidden />
    </Pressable>
  );
}

function FollowButton({ animal, onError }: { animal: Animal; onError: (text: string) => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const toggle = useToggleFollow(animal.id);
  const following = animal.followedByMe;

  const onPress = () => {
    if (status !== 'signedIn') {
      router.push('/(auth)/login');
      return;
    }
    toggle.mutate(!following, {
      onError: (err) => {
        const described = describeFollowError(err);
        if (described.kind === 'signIn') router.push('/(auth)/login');
        else onError(t(described.key));
      },
    });
  };

  return (
    <Button
      label={t(following ? 'animals.follow.following' : 'animals.follow.follow')}
      variant={following ? 'secondary' : 'primary'}
      onPress={onPress}
      disabled={toggle.isPending}
      accessibilityHint={t(
        following ? 'animals.follow.unfollowHint' : 'animals.follow.followHint',
        {
          name: animal.name,
        },
      )}
      style={styles.follow}
    />
  );
}

function PostsSection({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const posts = useAnimalPosts(animalId);
  const rows = chunkRows(toGridItems(posts.data?.pages));

  return (
    <View style={styles.posts}>
      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {t('animals.profile.postsTitle')}
      </Text>
      {posts.isPending ? (
        <StateView kind="loading" title={t('common.loading')} />
      ) : posts.isError ? (
        <StateView
          kind="error"
          title={t('animals.profile.postsErrorTitle')}
          actionLabel={t('common.retry')}
          onAction={() => void posts.refetch()}
        />
      ) : rows.length === 0 ? (
        <StateView
          kind="empty"
          icon="images-outline"
          title={t('animals.profile.postsEmptyTitle')}
          body={t('animals.profile.postsEmptyBody')}
        />
      ) : (
        <PostGrid
          rows={rows}
          onPress={(id) => router.push({ pathname: '/posts/[id]', params: { id } })}
          hasMore={posts.hasNextPage}
          loadingMore={posts.isFetchingNextPage}
          onLoadMore={() => void posts.fetchNextPage()}
          labels={{
            tile: (index, total) => t('animals.profile.postThumb', { index, total }),
            multiPhoto: t('animals.profile.multiPhoto'),
            loadMore: t('animals.profile.loadMore'),
          }}
        />
      )}
    </View>
  );
}

function Gallery({ photos, name }: { photos: Photo[]; name: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const height = Math.round(width * 0.8);

  if (photos.length === 0) {
    return (
      <View
        style={[styles.galleryEmpty, { height, backgroundColor: colors.surface }]}
        accessibilityLabel={t('animals.detail.noPhotos')}
      >
        <Ionicons name="paw" size={64} color={colors.muted} accessibilityElementsHidden />
        <Text style={[styles.galleryEmptyText, { color: colors.muted }]}>
          {t('animals.detail.noPhotos')}
        </Text>
      </View>
    );
  }

  return (
    <View accessibilityLabel={t('animals.detail.galleryLabel', { name })}>
      <FlatList
        data={photos}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p) => p.id}
        onMomentumScrollEnd={(e) =>
          setIndex(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)))
        }
        renderItem={({ item, index: i }) => (
          <Image
            source={{ uri: item.large.url }}
            placeholder={{ uri: item.thumb.url }}
            style={{ width, height }}
            contentFit="cover"
            transition={200}
            accessibilityLabel={t('animals.photos.gallery', { index: i + 1, total: photos.length })}
          />
        )}
      />
      {photos.length > 1 ? (
        <View style={[styles.counter, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
          <Text style={styles.counterText}>
            {t('animals.photos.gallery', { index: index + 1, total: photos.length })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Stat({
  value,
  label,
  onPress,
  accessibilityHint,
}: {
  value: number;
  label: string;
  onPress?: () => void;
  accessibilityHint?: string;
}) {
  const { colors } = useTheme();
  if (!onPress) {
    return (
      <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
        <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
        <Text style={[styles.statLabel, { color: colors.muted }]}>{label}</Text>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [styles.stat, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

function OwnerPanel({ animal, onEdit }: { animal: Animal; onEdit: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const remove = useDeleteAnimal();
  const [confirming, setConfirming] = useState(false);

  const confirmDelete = () => {
    remove.mutate(animal.id, {
      onSuccess: () => {
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)/profile');
      },
    });
  };

  return (
    <View style={styles.ownerPanel}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.row} accessible>
          <Text style={[styles.rowLabel, { color: colors.muted }]}>
            {t('animals.detail.microchip')}
          </Text>
          <Text style={[styles.rowValue, { color: colors.text }]}>
            {animal.microchip ?? t('animals.detail.microchipNone')}
          </Text>
          <View style={styles.privateLine}>
            <Ionicons
              name="lock-closed"
              size={14}
              color={colors.muted}
              accessibilityElementsHidden
            />
            <Text style={[styles.privateText, { color: colors.muted }]}>
              {t('animals.detail.microchipPrivate')}
            </Text>
          </View>
        </View>
      </View>

      {confirming ? (
        <View
          style={[
            styles.card,
            styles.confirm,
            { backgroundColor: colors.surface, borderColor: colors.danger },
          ]}
          accessibilityRole="alert"
        >
          <Text style={[styles.confirmTitle, { color: colors.text }]}>
            {t('animals.detail.deleteConfirmTitle', { name: animal.name })}
          </Text>
          <Text style={[styles.confirmBody, { color: colors.muted }]}>
            {t('animals.detail.deleteConfirmBody')}
          </Text>
          {remove.isError ? (
            <Text style={[styles.confirmBody, { color: colors.danger }]}>
              {getErrorCode(remove.error) === 'ANIMAL_HAS_ACTIVE_ALERT'
                ? t('errors.ANIMAL_HAS_ACTIVE_ALERT')
                : t('animals.detail.deleteError')}
            </Text>
          ) : null}
          <ButtonRow>
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => setConfirming(false)}
              disabled={remove.isPending}
            />
            <Button
              label={t('animals.detail.deleteConfirm')}
              onPress={confirmDelete}
              loading={remove.isPending}
              style={{ backgroundColor: colors.danger, borderColor: colors.danger }}
            />
          </ButtonRow>
        </View>
      ) : (
        // Deleting is never next to editing: its own red button, apart, at the end.
        <View style={styles.ownerActions}>
          <Button label={t('animals.detail.edit')} onPress={onEdit} />
          <Button
            testID="animal-delete"
            label={t('animals.detail.delete')}
            variant="danger"
            onPress={() => setConfirming(true)}
            style={styles.deleteAction}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl * 2, gap: spacing.md },
  galleryEmpty: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  galleryEmptyText: { fontSize: 15 },
  counter: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
  },
  counterText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  headerBlock: { paddingHorizontal: spacing.md, gap: spacing.sm },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  nameText: { flex: 1, gap: spacing.xs },
  name: { fontSize: 26, fontWeight: '800' },
  owner: { fontSize: 15 },
  follow: { minHeight: MIN_TOUCH + 4 },
  stats: { flexDirection: 'row', paddingHorizontal: spacing.md, gap: spacing.lg },
  stat: { alignItems: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center' },
  posts: { gap: spacing.sm, marginTop: spacing.sm },
  sectionTitle: { fontSize: 18, fontWeight: '700', paddingHorizontal: spacing.md },
  statValue: { fontSize: 20, fontWeight: '700' },
  statLabel: { fontSize: 13 },
  card: {
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  row: { paddingVertical: spacing.sm + 2, gap: 2 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 16, lineHeight: 22 },
  privateLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  privateText: { fontSize: 12 },
  ownerPanel: { gap: spacing.md },
  lostEntry: { paddingHorizontal: spacing.md },
  qrEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH + 8,
    paddingVertical: spacing.sm,
  },
  qrLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: spacing.xs + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 13, fontWeight: '700' },
  ownerActions: { gap: spacing.sm, paddingHorizontal: spacing.md },
  deleteAction: { marginTop: spacing.lg },
  confirm: { paddingVertical: spacing.md, gap: spacing.sm },
  confirmTitle: { fontSize: 17, fontWeight: '700' },
  confirmBody: { fontSize: 14, lineHeight: 20 },
});
