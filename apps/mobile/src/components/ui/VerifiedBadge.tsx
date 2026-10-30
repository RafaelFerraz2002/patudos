import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '@/theme';

interface Props {
  /** `full`: seal + "Verificado"; `compact`: the seal only (next to a name). */
  variant?: 'full' | 'compact';
  /** Seal size in points (compact defaults to 16, full to 18). */
  size?: number;
}

/** "Verificado" seal of a verified organization, in the `verified` colour. */
export function VerifiedBadge({ variant = 'compact', size }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const iconSize = size ?? (variant === 'full' ? 18 : 16);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('org.badge.a11y')}
      style={[styles.row, variant === 'full' && styles.full]}
      testID="verified-badge"
    >
      <Ionicons
        name="shield-checkmark"
        size={iconSize}
        color={colors.verified}
        accessibilityElementsHidden
      />
      {variant === 'full' ? (
        <Text style={[styles.label, { color: colors.verified }]}>{t('org.badge.label')}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  full: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '700' },
});
