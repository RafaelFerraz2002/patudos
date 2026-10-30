import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { shouldShowPushBanner, usePushPromptStore } from '@/notifications/push-prompt';
import { usePushPermission } from '@/notifications/use-push-permission';
import { radius, spacing, useTheme } from '@/theme';

interface Props {
  alertId: string;
  animalName: string;
}

/**
 * Owner, ACTIVE alert, push off: "Ativa as notificações para saberes logo quando alguém vir o
 * Bolinhas" until it is turned on or the banner is closed (remembered per alert). The text is the
 * explanation, so the button goes straight to the system prompt — or to the settings app once
 * the system no longer asks.
 */
export function AlertPushBanner({ alertId, animalName }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { state, asking, allow } = usePushPermission();
  const dismissed = usePushPromptStore((s) => s.dismissedBanners.includes(alertId));
  const dismiss = usePushPromptStore((s) => s.dismissBanner);
  // The "why notifications" sheet (e.g. right after publishing) is the ask of this moment: the
  // banner waits until it is answered.
  const sheetOpen = usePushPromptStore((s) => s.pending !== null);

  if (sheetOpen || !shouldShowPushBanner(state, dismissed)) return null;
  const blocked = state === 'blocked';

  return (
    <View
      testID="alert-push-banner"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]}
    >
      <View style={styles.header}>
        <Ionicons
          name="notifications-off-outline"
          size={22}
          color={colors.primary}
          accessibilityElementsHidden
        />
        <Text style={[styles.text, { color: colors.text }]}>
          {t('alerts.detail.pushBanner', { name: animalName })}
        </Text>
        <IconButton
          testID="alert-push-banner-dismiss"
          icon="close"
          accessibilityLabel={t('alerts.detail.pushBannerDismiss')}
          color={colors.muted}
          onPress={() => dismiss(alertId)}
        />
      </View>
      <Button
        testID="alert-push-banner-action"
        label={blocked ? t('zone.openSettings') : t('alerts.detail.pushBannerAllow')}
        variant="secondary"
        loading={asking}
        onPress={() => {
          if (blocked) void Linking.openSettings();
          else void allow();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  text: { flex: 1, fontSize: 15, lineHeight: 21 },
});
