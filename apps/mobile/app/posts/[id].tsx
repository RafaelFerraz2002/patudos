import { Ionicons } from '@expo/vector-icons';
import { type Comment, COMMENT_MAX, type Post } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { TextLink } from '@/components/ui/TextLink';
import { CommentRow } from '@/features/posts/CommentRow';
import { type Feedback, PostCard } from '@/features/posts/PostCard';
import {
  flattenComments,
  useAddComment,
  useComments,
  useDeleteComment,
  usePost,
} from '@/features/posts/queries';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export default function PostDetailScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const post = usePost(id);
  useMe();
  const notFound =
    post.error instanceof ApiClientError &&
    (post.error.statusCode === 404 || post.error.code === 'POST_NOT_FOUND');

  return (
    <>
      <Stack.Screen options={{ title: t('social.detail.title') }} />
      <Screen>
        {post.data ? (
          <PostDetail post={post.data} />
        ) : post.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : notFound ? (
          <StateView
            kind="empty"
            title={t('social.detail.notFoundTitle')}
            body={t('social.detail.notFoundBody')}
            icon="help-circle-outline"
          />
        ) : (
          <StateView
            kind="error"
            title={t('social.detail.loadErrorTitle')}
            actionLabel={t('common.retry')}
            onAction={() => void post.refetch()}
          />
        )}
      </Screen>
    </>
  );
}

function PostDetail({ post }: { post: Post }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const myId = useSession((s) => s.user?.id);
  const signedIn = status === 'signedIn';

  const comments = useComments(post.id);
  const addComment = useAddComment(post.id);
  const deleteComment = useDeleteComment(post.id);
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const items = flattenComments(comments.data);
  const trimmed = text.trim();
  const tooLong = trimmed.length > COMMENT_MAX;
  const canSend = trimmed.length > 0 && !tooLong && !addComment.isPending;

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  const send = () => {
    if (!canSend) return;
    setFeedback(null);
    addComment.mutate(trimmed, {
      onSuccess: () => setText(''),
      onError: () => setFeedback({ kind: 'error', text: t('social.detail.commentError') }),
    });
  };

  const onDeleteComment = (commentId: string) => {
    setFeedback(null);
    deleteComment.mutate(commentId, {
      onError: () => setFeedback({ kind: 'error', text: t('social.detail.deleteCommentError') }),
    });
  };

  const renderItem = ({ item }: { item: Comment }) => {
    const isMine = !!myId && myId === item.author.id;
    return (
      <CommentRow
        comment={item}
        canDelete={isMine || (!!myId && myId === post.author.id)}
        canReport={signedIn && !isMine}
        deleting={deleteComment.isPending && deleteComment.variables === item.id}
        onDelete={onDeleteComment}
        onFeedback={setFeedback}
      />
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
      style={styles.flex}
    >
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View>
            <PostCard post={post} variant="detail" onDeleted={leave} />
            <Text style={[styles.commentsTitle, { color: colors.text }]} accessibilityRole="header">
              {t('social.detail.commentsTitle')}
            </Text>
            {feedback ? (
              <View style={styles.notice}>
                <Notice kind={feedback.kind} text={feedback.text} />
              </View>
            ) : null}
            {comments.isPending ? (
              <StateView kind="loading" title={t('common.loading')} />
            ) : comments.isError && items.length === 0 ? (
              <StateView
                kind="error"
                title={t('social.detail.commentsLoadError')}
                actionLabel={t('common.retry')}
                onAction={() => void comments.refetch()}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          comments.isSuccess ? (
            <StateView
              kind="empty"
              title={t('social.detail.noComments')}
              body={t('social.detail.noCommentsBody')}
              icon="chatbubble-ellipses-outline"
            />
          ) : null
        }
        ListFooterComponent={
          comments.hasNextPage ? (
            <Button
              label={t('social.detail.loadMore')}
              variant="secondary"
              loading={comments.isFetchingNextPage}
              onPress={() => void comments.fetchNextPage()}
              style={styles.loadMore}
            />
          ) : null
        }
      />

      <View
        style={[
          styles.composer,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        {signedIn ? (
          <>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('social.detail.commentPlaceholder')}
              placeholderTextColor={colors.muted}
              accessibilityLabel={t('social.detail.commentLabel')}
              accessibilityHint={
                tooLong ? t('social.detail.commentTooLong', { max: COMMENT_MAX }) : undefined
              }
              multiline
              maxLength={COMMENT_MAX + 50}
              editable={!addComment.isPending}
              style={[
                styles.input,
                {
                  backgroundColor: colors.background,
                  borderColor: tooLong ? colors.danger : colors.borderStrong,
                  color: colors.text,
                },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('social.detail.send')}
              accessibilityState={{ disabled: !canSend, busy: addComment.isPending }}
              disabled={!canSend}
              onPress={send}
              style={({ pressed }) => [
                styles.send,
                { backgroundColor: colors.primary, opacity: !canSend ? 0.5 : pressed ? 0.85 : 1 },
              ]}
            >
              <Ionicons
                name="send"
                size={20}
                color={colors.onPrimary}
                accessibilityElementsHidden
              />
            </Pressable>
          </>
        ) : (
          <TextLink
            label={t('social.detail.signInToComment')}
            onPress={() => router.push('/(auth)/login')}
            style={styles.flex}
          />
        )}
      </View>
      {tooLong ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.tooLong, { color: colors.danger, backgroundColor: colors.surface }]}
        >
          {t('social.detail.commentTooLong', { max: COMMENT_MAX })}
        </Text>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: spacing.lg },
  commentsTitle: {
    fontSize: 17,
    fontWeight: '700',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  notice: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  loadMore: { marginHorizontal: spacing.md, marginTop: spacing.md },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: 16,
  },
  send: {
    width: MIN_TOUCH + 4,
    height: MIN_TOUCH + 4,
    borderRadius: (MIN_TOUCH + 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tooLong: { fontSize: 13, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
});
