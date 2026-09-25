import { Link, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';

export default function NotFoundScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: t('app.name') }} />
      <Screen>
        <StateView kind="error" title={t('errors.notFoundScreen')} icon="help-circle-outline" />
        <Link href="/" style={styles.link} accessibilityRole="link">
          <Text style={[styles.linkText, { color: colors.primary }]}>{t('errors.goHome')}</Text>
        </Link>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  link: {
    alignSelf: 'center',
    minHeight: MIN_TOUCH,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xl,
  },
  linkText: { fontSize: 16, fontWeight: '600' },
});
