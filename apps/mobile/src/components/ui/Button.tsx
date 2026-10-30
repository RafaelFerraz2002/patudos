import { ActivityIndicator, Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

interface Props {
  label: string;
  onPress?: () => void;
  /** `danger`: destructive actions (danger text and border on the surface). */
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  /** Screen-reader name when the visible label alone is ambiguous ("Ligar" → "Ligar para …"). */
  accessibilityLabel?: string;
  style?: ViewStyle;
  /** E2E selector (Maestro flows in .maestro/). */
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  accessibilityHint,
  accessibilityLabel,
  style,
  testID,
}: Props) {
  const { colors } = useTheme();
  const isPrimary = variant === 'primary';
  const inactive = disabled || loading;
  const borderColor = isPrimary
    ? colors.primary
    : variant === 'danger'
      ? colors.danger
      : colors.borderStrong;
  const textColor = isPrimary
    ? colors.onPrimary
    : variant === 'danger'
      ? colors.danger
      : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: isPrimary ? colors.primary : colors.surface,
          borderColor,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.label, { color: textColor }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TOUCH + 4,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 16, fontWeight: '600' },
});
