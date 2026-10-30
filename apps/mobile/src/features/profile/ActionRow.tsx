import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  /** Replaces the chevron, e.g. `open-outline` for rows that leave the app. */
  trailingIcon?: keyof typeof Ionicons.glyphMap;
  testID?: string;
}

/** Full-width list row used for the profile actions (icon + label + chevron or `trailingIcon`). */
export function ActionRow({
  icon,
  label,
  onPress,
  tone = 'default',
  loading,
  disabled,
  accessibilityHint,
  trailingIcon = 'chevron-forward',
  testID,
}: Props) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.danger : colors.text;
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: inactive ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={22} color={color} accessibilityElementsHidden />
      <Text style={[styles.label, { color }]}>{label}</Text>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Ionicons name={trailingIcon} size={20} color={colors.muted} accessibilityElementsHidden />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH + 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  label: { flex: 1, fontSize: 16, fontWeight: '500' },
});
