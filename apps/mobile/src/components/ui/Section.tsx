import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '@/theme';

interface Props {
  title: string;
  /** Neutral help text under the content, replaced by `error` when there is one. */
  hint?: string;
  /** Already-translated error message; announced to screen readers. */
  error?: string;
  children: ReactNode;
}

/** Titled form group: title, content, then an error or a hint. */
export function Section({ title, hint, error, children }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  title: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
});
