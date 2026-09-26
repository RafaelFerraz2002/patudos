import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/theme';
import { useUnreadCount } from './queries';

const BADGE_MAX = 99;

/** Header bell with the unread count; only for signed-in users. */
export function UnreadBell() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  if (!signedIn) return null;
  return <Bell />;
}

function Bell() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const count = useUnreadCount().data?.unreadCount ?? 0;
  const label = count > 0 ? t('notifications.bellUnread', { count }) : t('notifications.bell');

  return (
    <View>
      <IconButton
        icon="notifications-outline"
        accessibilityLabel={label}
        onPress={() => router.push('/notifications')}
      />
      {count > 0 ? (
        <View
          style={[styles.badge, { backgroundColor: colors.primary }]}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={[styles.badgeText, { color: colors.onPrimary }]}>
            {count > BADGE_MAX ? t('notifications.badgeMax') : String(count)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
