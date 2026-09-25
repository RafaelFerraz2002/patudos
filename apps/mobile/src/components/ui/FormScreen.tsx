import { type PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { spacing } from '@/theme';
import { Screen } from './Screen';

interface Props extends PropsWithChildren {
  /** Height of the navigation header above this screen (iOS only needs it). */
  keyboardVerticalOffset?: number;
}

/** Scrollable form body that keeps the focused field above the keyboard. */
export function FormScreen({ children, keyboardVerticalOffset }: Props) {
  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={keyboardVerticalOffset ?? (Platform.OS === 'ios' ? 96 : 0)}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2, gap: spacing.md },
});
