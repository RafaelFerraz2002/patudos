import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

type PassThrough = Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'onBlur'
  | 'onFocus'
  | 'placeholder'
  | 'maxLength'
  | 'editable'
  | 'testID'
>;

interface Props extends PassThrough {
  label: string;
  /** Already-translated error message; shown under the field and announced. */
  error?: string | null;
  helper?: string;
  /** Already-formatted counter (e.g. "120/2000") shown at the bottom right. */
  counter?: string;
  /** Approximate visible lines; the field grows with the content. */
  minLines?: number;
  accessibilityLabel?: string;
}

/** Multi-line sibling of TextField (captions, comments). ≥ 44 pt, AA contrast from the theme. */
export function TextArea({
  label,
  error,
  helper,
  counter,
  minLines = 4,
  accessibilityLabel,
  editable = true,
  ...input
}: Props) {
  const { colors } = useTheme();
  const hasError = !!error;
  const message = error ?? helper;
  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        {...input}
        editable={editable}
        multiline
        textAlignVertical="top"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={message}
        placeholderTextColor={colors.muted}
        style={[
          styles.input,
          {
            minHeight: Math.max(MIN_TOUCH + 4, minLines * 22 + spacing.md * 2),
            backgroundColor: colors.surface,
            borderColor: hasError ? colors.danger : colors.borderStrong,
            color: colors.text,
            opacity: editable ? 1 : 0.6,
          },
        ]}
      />
      {message || counter ? (
        <View style={styles.footer}>
          <Text
            accessibilityLiveRegion={hasError ? 'polite' : 'none'}
            style={[styles.message, { color: hasError ? colors.danger : colors.muted }]}
          >
            {message ?? ''}
          </Text>
          {counter ? (
            <Text style={[styles.counter, { color: colors.muted }]}>{counter}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { fontSize: 15, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: 16,
    lineHeight: 22,
  },
  footer: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  message: { flex: 1, fontSize: 13, lineHeight: 18 },
  counter: { fontSize: 13, lineHeight: 18 },
});
