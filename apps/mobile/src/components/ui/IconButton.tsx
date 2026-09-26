import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  /** Required: icon-only controls must be named for screen readers. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress?: () => void;
  /** Optional short text next to the icon (a count, for instance). */
  text?: string;
  color?: string;
  size?: number;
  disabled?: boolean;
  selected?: boolean;
  style?: ViewStyle;
  testID?: string;
}

/** Icon (+ optional text) button with a guaranteed 44 pt touch target. */
export function IconButton({
  icon,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  text,
  color,
  size = 24,
  disabled,
  selected,
  style,
  testID,
}: Props) {
  const { colors } = useTheme();
  const tint = color ?? colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.base, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }, style]}
    >
      <Ionicons name={icon} size={size} color={tint} accessibilityElementsHidden />
      {text ? <Text style={[styles.text, { color: tint }]}>{text}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm,
  },
  text: { fontSize: 15, fontWeight: '600' },
});
