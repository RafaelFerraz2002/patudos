import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Section } from '@/components/ui/Section';
import { usePushPermission } from '@/notifications/use-push-permission';
import { spacing, useTheme } from '@/theme';

/** Push opt-in: explains why before the system prompt; blocked → the settings app. */
export function PushSection() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { state, asking, allow } = usePushPermission();

  let content;
  switch (state) {
    case 'loading':
      content = (
        <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
      );
      break;
    case 'granted':
      content = <Notice kind="success" text={t('zone.pushGranted')} />;
      break;
    case 'blocked':
      content = (
        <>
          <Text style={[styles.body, { color: colors.text }]}>{t('zone.pushBlocked')}</Text>
          <Button
            label={t('zone.openSettings')}
            variant="secondary"
            onPress={() => void Linking.openSettings()}
          />
        </>
      );
      break;
    default:
      content = (
        <>
          <Text style={[styles.body, { color: colors.text }]}>{t('zone.pushExplain')}</Text>
          {state === 'denied' ? (
            <Text style={[styles.body, { color: colors.muted }]}>{t('zone.pushDenied')}</Text>
          ) : null}
          <Button label={t('zone.pushAllow')} loading={asking} onPress={() => void allow()} />
        </>
      );
  }

  return (
    <Section title={t('zone.push')}>
      <View style={styles.content}>{content}</View>
    </Section>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  body: { fontSize: 15, lineHeight: 22 },
});
