import { Ionicons } from '@expo/vector-icons';
import { type Notification, type NotificationType } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRelativeTime } from '@/features/posts/time';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { notificationText } from './notification-text';

const ICON: Record<NotificationType, keyof typeof Ionicons.glyphMap> = {
  ALERT_NEARBY: 'alert-circle-outline',
  FOUND_NEARBY: 'paw-outline',
  SIGHTING: 'eye-outline',
  HAVE_IT: 'hand-left-outline',
  MATCH: 'git-compare-outline',
  MESSAGE: 'chatbubble-outline',
  QR_SCAN: 'qr-code-outline',
  ORG_VERIFICATION: 'shield-checkmark-outline',
  HEALTH_REMINDER: 'medkit-outline',
};

/** ORG_VERIFICATION: the verified shield only for an approval, never for a rejection. */
function iconFor(n: Notification): keyof typeof Ionicons.glyphMap {
  if (n.type === 'ORG_VERIFICATION' && n.payload.status !== 'VERIFIED') {
    return 'close-circle-outline';
  }
  return ICON[n.type];
}

interface Props {
  notification: Notification;
  onPress: () => void;
}

export function NotificationRow({ notification, onPress }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const unread = notification.readAt === null;
  const text = notificationText(notification, t, i18n.language);
  const time = formatRelativeTime(notification.createdAt, new Date(), i18n.language, t);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(unread ? 'notifications.rowUnread' : 'notifications.row', {
        text,
        time,
      })}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: unread ? colors.primary : colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Ionicons
        name={iconFor(notification)}
        size={24}
        color={unread ? colors.primary : colors.muted}
        accessibilityElementsHidden
      />
      <View style={styles.body}>
        <Text
          style={[styles.text, { color: colors.text, fontWeight: unread ? '700' : '400' }]}
          numberOfLines={3}
        >
          {text}
        </Text>
        <Text style={[styles.time, { color: colors.muted }]}>{time}</Text>
      </View>
      {unread ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: MIN_TOUCH,
  },
  body: { flex: 1, gap: spacing.xs },
  text: { fontSize: 15, lineHeight: 21 },
  time: { fontSize: 13 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
