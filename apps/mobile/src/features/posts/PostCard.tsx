import { Ionicons } from '@expo/vector-icons';
import { type AnimalSummary, type Post } from '@patudos/shared';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { ActionSheet, type ActionSheetAction } from '@/components/ui/ActionSheet';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { useDeletePost, useToggleLike } from '@/features/feed/queries';
import { Avatar } from '@/features/profile/Avatar';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { PhotoCarousel } from './PhotoCarousel';
import { ReportSheet } from './ReportSheet';
import { formatDistanceKm, formatRelativeTime } from './time';
import { useBlockUser } from './use-moderation';

export interface Feedback {
  kind: 'success' | 'error';
  text: string;
}

interface Props {
  post: Post;
  /** `feed` truncates the caption and opens the detail on tap; `detail` shows everything. */
  variant: 'feed' | 'detail';
  /** Shows "≈ 2 km" when the post carries a distance (nearby feed: whole km, minimum 1). */
  showDistance?: boolean;
  /** Detail screen: leave after the post was deleted. */
  onDeleted?: () => void;
}

type Sheet = null | 'menu' | 'confirmBlock' | 'confirmDelete' | 'report';

/** Caption longer than this (or with many lines) gets a "Ver mais" toggle in the feed. */
const CAPTION_COLLAPSE_CHARS = 160;
const CAPTION_COLLAPSE_LINES = 3;
const FEEDBACK_MS = 4000;

export function PostCard({ post, variant, showDistance, onDeleted }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const [expanded, setExpanded] = useState(variant === 'detail');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const status = useSession((s) => s.status);
  const myId = useSession((s) => s.user?.id);
  const signedIn = status === 'signedIn';
  const isOwn = !!myId && myId === post.author.id;

  const toggleLike = useToggleLike(post.id);
  const deletePost = useDeletePost();
  const blockUser = useBlockUser();

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  const openDetail = () => router.push(`/posts/${post.id}`);
  const openAnimal = (animal: AnimalSummary) => router.push(`/animals/${animal.id}`);

  const onLike = () => {
    if (!signedIn) {
      router.push('/(auth)/login');
      return;
    }
    toggleLike.mutate(!post.likedByMe, {
      onError: () => setFeedback({ kind: 'error', text: t('social.post.likeError') }),
    });
  };

  const onDelete = () => {
    deletePost.mutate(post.id, {
      onSuccess: () => {
        setSheet(null);
        onDeleted?.();
      },
      onError: () => {
        setSheet(null);
        setFeedback({ kind: 'error', text: t('social.post.deleteError') });
      },
    });
  };

  const onBlock = () => {
    blockUser.mutate(post.author.id, {
      onSuccess: () => {
        setSheet(null);
        setFeedback({ kind: 'success', text: t('social.post.blocked') });
        if (variant === 'detail') onDeleted?.();
      },
      onError: () => {
        setSheet(null);
        setFeedback({ kind: 'error', text: t('social.post.blockError') });
      },
    });
  };

  const menuActions: ActionSheetAction[] = isOwn
    ? [
        {
          key: 'delete',
          label: t('social.post.delete'),
          icon: 'trash-outline',
          destructive: true,
          onPress: () => setSheet('confirmDelete'),
        },
      ]
    : [
        {
          key: 'report',
          label: t('social.post.report'),
          icon: 'flag-outline',
          onPress: () => setSheet('report'),
        },
        {
          key: 'block',
          label: t('social.post.block'),
          icon: 'ban-outline',
          destructive: true,
          onPress: () => setSheet('confirmBlock'),
        },
      ];

  const longCaption =
    post.caption.length > CAPTION_COLLAPSE_CHARS ||
    post.caption.split('\n').length > CAPTION_COLLAPSE_LINES;
  const collapsed = !expanded && longCaption;
  const time = formatRelativeTime(post.createdAt, new Date(), i18n.language, t);
  const distance =
    showDistance && typeof post.distanceKm === 'number'
      ? formatDistanceKm(post.distanceKm, i18n.language, t)
      : null;

  return (
    <View
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.header}>
        <Avatar
          name={post.author.displayName}
          photo={post.author.avatar}
          size={40}
          accessibilityLabel={t('social.post.avatar', { name: post.author.displayName })}
        />
        <View style={styles.identity}>
          <Text style={[styles.author, { color: colors.text }]} numberOfLines={1}>
            {post.author.displayName}
          </Text>
          <View style={styles.metaRow}>
            <Text style={[styles.meta, { color: colors.muted }]}>{time}</Text>
            {post.visibility === 'FOLLOWERS' ? (
              <View style={styles.metaItem}>
                <Ionicons
                  name="lock-closed"
                  size={12}
                  color={colors.muted}
                  accessibilityElementsHidden
                />
                <Text style={[styles.meta, { color: colors.muted }]}>
                  {t('social.post.followersOnly')}
                </Text>
              </View>
            ) : null}
            {distance ? (
              <View style={styles.metaItem}>
                <Ionicons
                  name="location-outline"
                  size={12}
                  color={colors.muted}
                  accessibilityElementsHidden
                />
                <Text style={[styles.meta, { color: colors.muted }]}>{distance}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <IconButton
          icon="ellipsis-horizontal"
          accessibilityLabel={t('social.post.more')}
          onPress={() => setSheet('menu')}
          color={colors.muted}
        />
      </View>

      {post.animals.length > 0 ? (
        <View style={styles.animals}>
          {post.animals.map((animal) => (
            <Pressable
              key={animal.id}
              accessibilityRole="button"
              accessibilityLabel={t('social.post.animalChip', { name: animal.name })}
              onPress={() => openAnimal(animal)}
              style={({ pressed }) => [
                styles.animalChip,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              {animal.thumb ? (
                <Image
                  source={{ uri: animal.thumb.url }}
                  style={styles.animalThumb}
                  contentFit="cover"
                  accessibilityElementsHidden
                />
              ) : (
                <Ionicons name="paw" size={16} color={colors.primary} accessibilityElementsHidden />
              )}
              <Text style={[styles.animalName, { color: colors.text }]} numberOfLines={1}>
                {animal.name}
              </Text>
            </Pressable>
          ))}
          {post.type === 'REUNION' ? (
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.badgeText, { color: colors.onPrimary }]}>
                {t('social.post.reunion')}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <PhotoCarousel photos={post.photos} width={width - 2} hiRes={variant === 'detail'} />

      {post.caption ? (
        <View style={styles.captionBlock}>
          <Text
            style={[styles.caption, { color: colors.text }]}
            numberOfLines={collapsed ? CAPTION_COLLAPSE_LINES : undefined}
          >
            {post.caption}
          </Text>
          {longCaption ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? t('social.post.readLess') : t('social.post.readMore')}
              onPress={() => setExpanded((v) => !v)}
              style={styles.readMore}
            >
              <Text style={[styles.readMoreText, { color: colors.primary }]}>
                {expanded ? t('social.post.readLess') : t('social.post.readMore')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        <IconButton
          icon={post.likedByMe ? 'heart' : 'heart-outline'}
          color={post.likedByMe ? colors.primary : colors.text}
          selected={post.likedByMe}
          accessibilityLabel={post.likedByMe ? t('social.post.unlike') : t('social.post.like')}
          accessibilityHint={t('social.post.likes', { count: post.likesCount })}
          text={String(post.likesCount)}
          onPress={onLike}
        />
        <IconButton
          icon="chatbubble-outline"
          accessibilityLabel={t('social.post.comments')}
          accessibilityHint={t('social.post.comments', { count: post.commentsCount })}
          text={String(post.commentsCount)}
          onPress={variant === 'feed' ? openDetail : undefined}
          disabled={variant === 'detail'}
          style={variant === 'detail' ? styles.staticAction : undefined}
        />
        {variant === 'feed' ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('social.post.open')}
            onPress={openDetail}
            style={({ pressed }) => [styles.openLink, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.openLinkText, { color: colors.muted }]}>
              {t('social.post.open')}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={colors.muted}
              accessibilityElementsHidden
            />
          </Pressable>
        ) : null}
      </View>

      {feedback ? (
        <View style={styles.feedback}>
          <Notice kind={feedback.kind} text={feedback.text} />
        </View>
      ) : null}

      <ActionSheet
        visible={sheet === 'menu'}
        onClose={() => setSheet(null)}
        cancelLabel={t('common.cancel')}
        actions={menuActions}
      />
      <ActionSheet
        visible={sheet === 'confirmDelete'}
        onClose={() => (deletePost.isPending ? undefined : setSheet(null))}
        title={t('social.post.deleteConfirmTitle')}
        message={t('social.post.deleteConfirmBody')}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            label: t('social.post.deleteConfirm'),
            icon: 'trash-outline',
            destructive: true,
            loading: deletePost.isPending,
            onPress: onDelete,
          },
        ]}
      />
      <ActionSheet
        visible={sheet === 'confirmBlock'}
        onClose={() => (blockUser.isPending ? undefined : setSheet(null))}
        title={t('social.post.blockConfirmTitle', { name: post.author.displayName })}
        message={t('social.post.blockConfirmBody')}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            label: t('social.post.blockConfirm'),
            icon: 'ban-outline',
            destructive: true,
            loading: blockUser.isPending,
            onPress: onBlock,
          },
        ]}
      />
      <ReportSheet
        visible={sheet === 'report'}
        onClose={() => setSheet(null)}
        target={{ targetType: 'POST', targetId: post.id }}
        onResult={setFeedback}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    marginBottom: spacing.sm,
    paddingBottom: spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
  },
  identity: { flex: 1, gap: 2 },
  author: { fontSize: 15, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  meta: { fontSize: 13 },
  animals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  animalChip: {
    minHeight: MIN_TOUCH - 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingLeft: spacing.xs + 2,
    paddingRight: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1,
    maxWidth: '100%',
  },
  animalThumb: { width: 26, height: 26, borderRadius: 13 },
  animalName: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  badgeText: { fontSize: 12, fontWeight: '700' },
  captionBlock: { paddingHorizontal: spacing.md, paddingTop: spacing.sm + 2 },
  caption: { fontSize: 15, lineHeight: 22 },
  readMore: { minHeight: MIN_TOUCH - 12, justifyContent: 'center', alignSelf: 'flex-start' },
  readMoreText: { fontSize: 14, fontWeight: '600' },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  staticAction: { opacity: 1 },
  openLink: {
    marginLeft: 'auto',
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.sm,
  },
  openLinkText: { fontSize: 14, fontWeight: '600' },
  feedback: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
});
