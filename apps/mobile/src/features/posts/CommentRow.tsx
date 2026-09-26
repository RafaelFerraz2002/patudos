import { type Comment } from '@patudos/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionSheet, type ActionSheetAction } from '@/components/ui/ActionSheet';
import { IconButton } from '@/components/ui/IconButton';
import { Avatar } from '@/features/profile/Avatar';
import { spacing, useTheme } from '@/theme';
import { type Feedback } from './PostCard';
import { ReportSheet } from './ReportSheet';
import { formatRelativeTime } from './time';

interface Props {
  comment: Comment;
  /** Author of the comment or owner of the post. */
  canDelete: boolean;
  /** Signed-in users can report other people's comments. */
  canReport: boolean;
  deleting: boolean;
  onDelete: (commentId: string) => void;
  onFeedback: (feedback: Feedback) => void;
}

type Sheet = null | 'menu' | 'confirmDelete' | 'report';

/** One comment with its overflow menu (long-press or the "⋯" button opens it). */
export function CommentRow({
  comment,
  canDelete,
  canReport,
  deleting,
  onDelete,
  onFeedback,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [sheet, setSheet] = useState<Sheet>(null);
  const hasMenu = canDelete || canReport;

  const actions: ActionSheetAction[] = [
    ...(canReport
      ? [
          {
            key: 'report',
            label: t('social.detail.reportComment'),
            icon: 'flag-outline' as const,
            onPress: () => setSheet('report'),
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            key: 'delete',
            label: t('social.detail.deleteComment'),
            icon: 'trash-outline' as const,
            destructive: true,
            onPress: () => setSheet('confirmDelete'),
          },
        ]
      : []),
  ];

  return (
    <Pressable
      onLongPress={hasMenu ? () => setSheet('menu') : undefined}
      accessibilityHint={hasMenu ? t('social.detail.commentOptions') : undefined}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border, opacity: pressed && hasMenu ? 0.85 : 1 },
      ]}
    >
      <Avatar
        name={comment.author.displayName}
        photo={comment.author.avatar}
        size={32}
        accessibilityLabel={t('social.post.avatar', { name: comment.author.displayName })}
      />
      <View style={styles.body}>
        <View style={styles.meta}>
          <Text style={[styles.author, { color: colors.text }]} numberOfLines={1}>
            {comment.author.displayName}
          </Text>
          <Text style={[styles.time, { color: colors.muted }]}>
            {formatRelativeTime(comment.createdAt, new Date(), i18n.language, t)}
          </Text>
        </View>
        <Text style={[styles.text, { color: colors.text }]}>{comment.body}</Text>
      </View>
      {hasMenu ? (
        <IconButton
          icon="ellipsis-horizontal"
          accessibilityLabel={t('social.detail.commentOptions')}
          onPress={() => setSheet('menu')}
          color={colors.muted}
          size={20}
        />
      ) : null}

      <ActionSheet
        visible={sheet === 'menu'}
        onClose={() => setSheet(null)}
        cancelLabel={t('common.cancel')}
        actions={actions}
      />
      <ActionSheet
        visible={sheet === 'confirmDelete'}
        onClose={() => (deleting ? undefined : setSheet(null))}
        title={t('social.detail.deleteCommentConfirmTitle')}
        message={t('social.detail.deleteCommentConfirmBody')}
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            label: t('social.detail.deleteCommentConfirm'),
            icon: 'trash-outline',
            destructive: true,
            loading: deleting,
            onPress: () => {
              setSheet(null);
              onDelete(comment.id);
            },
          },
        ]}
      />
      <ReportSheet
        visible={sheet === 'report'}
        onClose={() => setSheet(null)}
        target={{ targetType: 'COMMENT', targetId: comment.id }}
        onResult={onFeedback}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 2, paddingTop: 2 },
  meta: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  author: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  time: { fontSize: 12 },
  text: { fontSize: 15, lineHeight: 21 },
});
