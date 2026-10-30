import { Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';

interface Props {
  label: string;
  onPress: () => void;
  /** Optional plain-text prefix shown before the link (e.g. "Ainda não tens conta?"). */
  prefix?: string;
  disabled?: boolean;
  style?: ViewStyle;
  testID?: string;
  /** Spoken after the label, e.g. "Abre no navegador" for links that leave the app. */
  accessibilityHint?: string;
}

/** Inline navigation link with a full 44 pt touch target. */
export function TextLink({
  label,
  onPress,
  prefix,
  disabled,
  style,
  testID,
  accessibilityHint,
}: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }, style]}
    >
      {prefix ? <Text style={[styles.prefix, { color: colors.muted }]}>{prefix} </Text> : null}
      <Text style={[styles.label, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TOUCH,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  prefix: { fontSize: 15 },
  label: { fontSize: 15, fontWeight: '600' },
});
