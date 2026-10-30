import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatPhone, openPhoneCall } from '@/lib/phone';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

interface Props {
  name: string;
  phone: string | null;
  email: string | null;
}

/**
 * Pinned at the top of a conversation when the counterpart shares a phone or email with me
 * (`otherContacts`), so a reunion doesn't depend on opening the details sheet. Renders
 * nothing when nothing is shared.
 */
export function SharedContactsCard({ name, phone, email }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!phone && !email) return null;

  return (
    <View
      testID="chat-shared-contacts"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t('chat.sharedContactsTitle', { name })}
      </Text>
      {phone ? (
        <ContactRow
          text={t('chat.sharedPhone', { phone: formatPhone(phone) })}
          actionLabel={t('chat.callShort')}
          accessibilityLabel={t('chat.callPhone', { phone: formatPhone(phone) })}
          icon="call-outline"
          onPress={() => void openPhoneCall(phone, t)}
        />
      ) : null}
      {email ? (
        <ContactRow
          text={t('chat.sharedEmail', { email })}
          actionLabel={t('chat.emailShort')}
          accessibilityLabel={t('chat.writeEmail', { email })}
          icon="mail-outline"
          onPress={() => void Linking.openURL(`mailto:${email}`).catch(() => undefined)}
        />
      ) : null}
    </View>
  );
}

function ContactRow({
  text,
  actionLabel,
  accessibilityLabel,
  icon,
  onPress,
}: {
  text: string;
  actionLabel: string;
  accessibilityLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.value, { color: colors.text }]} numberOfLines={1} selectable>
        {text}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [
          styles.action,
          { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Ionicons name={icon} size={18} color={colors.onPrimary} accessibilityElementsHidden />
        <Text style={[styles.actionLabel, { color: colors.onPrimary }]}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  title: { fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: { flex: 1, fontSize: 15 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 15, fontWeight: '600' },
});
