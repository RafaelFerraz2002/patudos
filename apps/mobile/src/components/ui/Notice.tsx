import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useTheme } from '@/theme';

type Kind = 'error' | 'success' | 'info';

interface Props {
  kind: Kind;
  text: string;
}

const ICON: Record<Kind, keyof typeof Ionicons.glyphMap> = {
  error: 'alert-circle-outline',
  success: 'checkmark-circle-outline',
  info: 'information-circle-outline',
};

/** Inline banner for form-level feedback. Errors are announced to screen readers. */
export function Notice({ kind, text }: Props) {
  const { colors } = useTheme();
  const tint =
    kind === 'error' ? colors.danger : kind === 'success' ? colors.success : colors.muted;
  return (
    <View
      accessibilityRole={kind === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: colors.surface, borderColor: tint }]}
    >
      <Ionicons name={ICON[kind]} size={22} color={tint} accessibilityElementsHidden />
      <Text style={[styles.text, { color: kind === 'info' ? colors.text : tint }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  text: { flex: 1, fontSize: 15, lineHeight: 21 },
});
