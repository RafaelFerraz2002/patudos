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
}

/** Full-width list row used for the profile actions (icon + label + chevron). */
export function ActionRow({
  icon,
  label,
  onPress,
  tone = 'default',
  loading,
  disabled,
  accessibilityHint,
}: Props) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.danger : colors.text;
  const inactive = disabled || loading;
  return (
    <Pressable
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
        <Ionicons
          name="chevron-forward"
          size={20}
          color={colors.muted}
          accessibilityElementsHidden
        />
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
