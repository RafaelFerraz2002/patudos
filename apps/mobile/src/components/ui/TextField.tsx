import { Ionicons } from '@expo/vector-icons';
import { type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

type PassThrough = Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'onBlur'
  | 'secureTextEntry'
  | 'keyboardType'
  | 'inputMode'
  | 'autoCapitalize'
  | 'autoComplete'
  | 'autoCorrect'
  | 'autoFocus'
  | 'textContentType'
  | 'maxLength'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'submitBehavior'
  | 'editable'
  | 'placeholder'
  | 'testID'
>;

interface Props extends PassThrough {
  label: string;
  /** Already-translated error message; shown under the field and announced. */
  error?: string | null;
  /** Neutral help text shown when there is no error. */
  helper?: string;
  accessibilityLabel?: string;
  ref?: Ref<TextInput>;
}

/** Labelled text input with error/help text. Always ≥ 44 pt tall; AA contrast from theme tokens. */
export function TextField({
  label,
  error,
  helper,
  accessibilityLabel,
  secureTextEntry,
  editable = true,
  ref,
  ...input
}: Props) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(!!secureTextEntry);
  const hasError = !!error;
  const message = error ?? helper;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surface,
            borderColor: hasError ? colors.danger : colors.borderStrong,
            opacity: editable ? 1 : 0.6,
          },
        ]}
      >
        <TextInput
          ref={ref}
          {...input}
          editable={editable}
          secureTextEntry={secureTextEntry ? hidden : false}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={message}
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.text }]}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setHidden((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={t(hidden ? 'auth.fields.showPassword' : 'auth.fields.hidePassword')}
            hitSlop={spacing.xs}
            style={styles.toggle}
          >
            <Ionicons
              name={hidden ? 'eye-outline' : 'eye-off-outline'}
              size={22}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
      </View>
      {message ? (
        <Text
          accessibilityLiveRegion={hasError ? 'polite' : 'none'}
          style={[styles.message, { color: hasError ? colors.danger : colors.muted }]}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { fontSize: 15, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
  },
  input: { flex: 1, fontSize: 16, minHeight: MIN_TOUCH + 2, paddingVertical: spacing.sm },
  toggle: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: { fontSize: 13, lineHeight: 18 },
});
