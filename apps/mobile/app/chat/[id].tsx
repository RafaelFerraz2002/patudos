import { type Conversation, MESSAGE_MAX } from '@patudos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { UserName } from '@/components/ui/UserName';
import { blockErrorKey } from '@/features/animals/moderation';
import { conversationContext } from '@/features/chat/context-title';
import { type ChatItem, groupByDay, toChatItems } from '@/features/chat/group-messages';
import { chatKeys } from '@/features/chat/keys';
import { MessageBubble } from '@/features/chat/MessageBubble';
import {
  flattenMessages,
  isPendingMessage,
  useConversation,
  useMessages,
  useSendMessage,
} from '@/features/chat/queries';
import { ScamNotice } from '@/features/chat/ScamNotice';
import { SharedContactsCard } from '@/features/chat/SharedContactsCard';
import { SharingSheet } from '@/features/chat/SharingSheet';
import { ReportSheet } from '@/features/posts/ReportSheet';
import { formatShortDate } from '@/features/posts/time';
import { useBlockUser } from '@/features/posts/use-moderation';
import { askForPushAt } from '@/notifications/push-prompt';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export default function ConversationScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversation = useConversation(id);
  const notFound =
    conversation.error instanceof ApiClientError &&
    (conversation.error.statusCode === 404 || conversation.error.code === 'CONVERSATION_NOT_FOUND');

  return (
    <>
      <Stack.Screen
        options={{
          title: conversation.data
            ? (conversation.data.other?.displayName ?? t('chat.deletedUser'))
            : t('chat.title'),
        }}
      />
      <Screen>
        {conversation.data ? (
          <ConversationView conversation={conversation.data} />
        ) : conversation.isError ? (
          notFound ? (
            <StateView
              kind="empty"
              title={t('errors.CONVERSATION_NOT_FOUND')}
              icon="help-circle-outline"
            />
          ) : (
            <StateView
              kind="error"
              title={t('chat.messagesError')}
              actionLabel={t('common.retry')}
              onAction={() => void conversation.refetch()}
            />
          )
        ) : (
          <StateView kind="loading" title={t('common.loading')} />
        )}
      </Screen>
    </>
  );
}

type Sheet = 'info' | 'report' | 'block' | null;

function ConversationView({ conversation }: { conversation: Conversation }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const meId = useSession((s) => s.user?.id);
  const focused = useIsFocused();
  const messagesQuery = useMessages(conversation.id, focused);
  const send = useSendMessage(conversation.id);
  const block = useBlockUser();
  const [draft, setDraft] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const other = conversation.other;
  // Suspended by moderation (often a scam): a fixed warning, and no more messages to them.
  const suspended = other?.suspended ?? false;
  const otherName = other?.displayName ?? t('chat.deletedUser');
  const messages = useMemo(() => flattenMessages(messagesQuery.data), [messagesQuery.data]);
  const items = useMemo(() => {
    const now = new Date();
    return toChatItems(
      groupByDay(messages, now, {
        today: t('chat.today'),
        yesterday: t('chat.yesterday'),
        date: (day) => formatShortDate(day, now, i18n.language),
      }),
    );
  }, [messages, t, i18n.language]);

  const loadOlder = useCallback(() => {
    if (messagesQuery.hasNextPage && !messagesQuery.isFetchingNextPage) {
      void messagesQuery.fetchNextPage();
    }
  }, [messagesQuery]);

  const canSend = other !== null && !suspended && draft.trim().length > 0 && !send.isPending;
  const submit = () => {
    const body = draft.trim();
    if (!body || other === null || suspended) return;
    setDraft('');
    setNotice(null);
    send.mutate(body, {
      // Without push the reply only shows when the app is opened (PROD-01).
      onSuccess: () => void askForPushAt('chatMessage'),
      onError: () => {
        // Give the text back so nothing typed is lost.
        setDraft((current) => (current ? current : body));
        setNotice({ kind: 'error', text: t('chat.sendError') });
      },
    });
  };

  const confirmBlock = () => {
    if (!other) return;
    block.mutate(other.id, {
      onSuccess: () => {
        setSheet(null);
        void queryClient.invalidateQueries({ queryKey: chatKeys.all });
        router.back();
      },
      onError: (err) => {
        setSheet(null);
        setNotice({ kind: 'error', text: t(blockErrorKey(err)) });
      },
    });
  };

  const renderItem = ({ item }: { item: ChatItem }) =>
    item.kind === 'day' ? (
      <View style={styles.day}>
        <Text
          style={[styles.dayText, { color: colors.muted, backgroundColor: colors.surface }]}
          accessibilityRole="header"
        >
          {item.title}
        </Text>
      </View>
    ) : (
      <MessageBubble
        message={item.message}
        mine={item.message.senderId === meId}
        senderName={otherName}
        pending={isPendingMessage(item.message)}
      />
    );

  let body;
  if (messagesQuery.isPending) {
    body = <StateView kind="loading" title={t('common.loading')} />;
  } else if (messagesQuery.isError && messages.length === 0) {
    body = (
      <StateView
        kind="error"
        title={t('chat.messagesError')}
        actionLabel={t('common.retry')}
        onAction={() => void messagesQuery.refetch()}
      />
    );
  } else if (messages.length === 0) {
    // Outside the inverted list: an inverted empty component would render upside down.
    body = <StateView kind="empty" icon="chatbubbles-outline" title={t('chat.noMessages')} />;
  } else {
    body = (
      <FlatList
        inverted
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        onEndReached={loadOlder}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.list}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          messagesQuery.isFetchingNextPage ? (
            <ActivityIndicator color={colors.primary} style={styles.loader} />
          ) : null
        }
      />
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          // An organization's name carries the "Verificado" seal and opens its profile.
          headerTitle: other?.org
            ? () => <UserName user={other} style={styles.headerTitle} />
            : undefined,
          headerRight: () => (
            <IconButton
              icon="information-circle-outline"
              accessibilityLabel={t('chat.info')}
              onPress={() => setSheet('info')}
            />
          ),
        }}
      />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
      >
        <ScamNotice />
        {suspended ? (
          <View style={styles.notice} testID="chat-suspended">
            <Notice kind="error" text={t('chat.suspendedWarning')} />
          </View>
        ) : null}
        <Text
          style={[styles.context, { color: colors.muted, borderBottomColor: colors.border }]}
          numberOfLines={1}
        >
          {conversationContext(conversation, t, i18n.language)}
        </Text>
        {other && !suspended ? (
          <SharedContactsCard
            name={otherName}
            phone={conversation.otherContacts.phone}
            email={conversation.otherContacts.email}
          />
        ) : null}
        {notice ? (
          <View style={styles.notice}>
            <Notice kind={notice.kind} text={notice.text} />
          </View>
        ) : null}
        <View style={styles.fill}>{body}</View>

        {other === null || suspended ? (
          <View style={[styles.composer, { borderTopColor: colors.border }]}>
            <Notice
              kind="info"
              text={t(other === null ? 'chat.deletedUserBody' : 'chat.suspendedBody')}
            />
          </View>
        ) : (
          <View
            style={[
              styles.composer,
              styles.composerRow,
              { borderTopColor: colors.border, backgroundColor: colors.background },
            ]}
          >
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t('chat.placeholder')}
              placeholderTextColor={colors.muted}
              accessibilityLabel={t('chat.placeholder')}
              multiline
              maxLength={MESSAGE_MAX}
              style={[
                styles.input,
                {
                  color: colors.text,
                  backgroundColor: colors.surface,
                  borderColor: colors.borderStrong,
                },
              ]}
            />
            <IconButton
              icon="send"
              accessibilityLabel={t('chat.send')}
              color={colors.primary}
              onPress={submit}
              disabled={!canSend}
            />
          </View>
        )}
      </KeyboardAvoidingView>

      <SharingSheet
        conversation={conversation}
        visible={sheet === 'info'}
        onClose={() => setSheet(null)}
        onReport={() => setSheet('report')}
        onBlock={() => setSheet('block')}
        onError={(text) => setNotice({ kind: 'error', text })}
      />

      {other ? (
        <>
          <ReportSheet
            visible={sheet === 'report'}
            onClose={() => setSheet(null)}
            target={{ targetType: 'USER', targetId: other.id }}
            onResult={setNotice}
          />
          <ActionSheet
            visible={sheet === 'block'}
            onClose={() => setSheet(null)}
            title={t('moderation.block.confirmTitle', { name: other.displayName })}
            message={t('moderation.block.confirmBody')}
            cancelLabel={t('common.cancel')}
            actions={[
              {
                key: 'block',
                label: t('moderation.block.confirm'),
                icon: 'ban-outline',
                destructive: true,
                loading: block.isPending,
                onPress: confirmBlock,
              },
            ]}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '600' },
  context: {
    fontSize: 13,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notice: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  list: { paddingVertical: spacing.sm },
  loader: { marginVertical: spacing.md },
  day: { alignItems: 'center', paddingVertical: spacing.sm },
  dayText: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.sm + 2,
    fontSize: 16,
  },
});
