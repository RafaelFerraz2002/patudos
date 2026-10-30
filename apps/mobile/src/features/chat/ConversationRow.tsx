import { type Conversation } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserName } from '@/components/ui/UserName';
import { Avatar } from '@/features/profile/Avatar';
import { formatRelativeTime } from '@/features/posts/time';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { conversationContext } from './context-title';

const AVATAR = 48;
const THUMB = 40;

interface Props {
  conversation: Conversation;
  /** My user id, to prefix my own last message with "Tu:". */
  meId: string | undefined;
  onPress: () => void;
}

/** Conversation list row: who, about what, last message, unread count and when. */
export function ConversationRow({ conversation, meId, onPress }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const name = conversation.other?.displayName ?? t('chat.deletedUser');
  const nameLabel = conversation.other?.org ? `${name}, ${t('org.badge.a11y')}` : name;
  const context = conversationContext(conversation, t, i18n.language);
  const last = conversation.lastMessage;
  const preview = !last
    ? t('chat.noMessagesPreview')
    : last.senderId === meId
      ? t('chat.youPreview', { body: last.body })
      : last.body;
  const when = formatRelativeTime(
    conversation.lastMessageAt ?? conversation.createdAt,
    new Date(),
    i18n.language,
    t,
  );
  const unread = conversation.unreadCount;
  const unreadLabel = unread > 0 ? t('chat.unread', { count: unread }) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[nameLabel, context, preview, unreadLabel, when]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Avatar
        name={name}
        photo={conversation.other?.avatar ?? null}
        size={AVATAR}
        accessibilityLabel={name}
      />
      <View style={styles.body}>
        <View style={styles.top}>
          <View style={styles.nameWrap}>
            <UserName
              user={conversation.other}
              fallback={name}
              style={unread > 0 ? styles.nameUnread : styles.name}
              // The whole row opens the conversation.
              linkToOrg={false}
            />
          </View>
          <Text style={[styles.when, { color: colors.muted }]}>{when}</Text>
        </View>
        <Text style={[styles.context, { color: colors.muted }]} numberOfLines={1}>
          {context}
        </Text>
        <View style={styles.top}>
          <Text
            style={[
              styles.preview,
              { color: unread > 0 ? colors.text : colors.muted },
              unread > 0 ? styles.bold : null,
            ]}
            numberOfLines={1}
          >
            {preview}
          </Text>
          {unread > 0 ? (
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.badgeText, { color: colors.onPrimary }]}>{unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
      {conversation.contextThumb ? (
        <Image
          source={{ uri: conversation.contextThumb.url }}
          style={[styles.thumb, { backgroundColor: colors.border }]}
          contentFit="cover"
          accessibilityElementsHidden
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: MIN_TOUCH,
  },
  body: { flex: 1, gap: 2 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nameWrap: { flex: 1, flexDirection: 'row' },
  name: { fontSize: 16, fontWeight: '600' },
  nameUnread: { fontSize: 16, fontWeight: '800' },
  bold: { fontWeight: '800' },
  when: { fontSize: 13 },
  context: { fontSize: 13 },
  preview: { flex: 1, fontSize: 14 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 12, fontWeight: '800' },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
});
