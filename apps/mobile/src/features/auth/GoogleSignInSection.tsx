import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { GoogleSignInButton } from '@/components/ui/GoogleSignInButton';
import { spacing, useTheme } from '@/theme';

interface Props {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/**
 * "Continuar com o Google" + "ou" at the top of the login and register forms: the one-tap path
 * comes before the form, so it is in sight with the keyboard closed (decision 268).
 */
export function GoogleSignInSection({ onPress, loading, disabled }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <GoogleSignInButton
        label={t('auth.google.button')}
        onPress={onPress}
        loading={loading}
        disabled={disabled}
      />
      <View
        style={styles.divider}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={[styles.line, { backgroundColor: colors.border }]} />
        <Text style={[styles.or, { color: colors.muted }]}>{t('auth.google.or')}</Text>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  or: { fontSize: 14 },
});
