import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '@/theme';
import { Button } from './Button';

type IconName = keyof typeof Ionicons.glyphMap;

interface Props {
  kind: 'empty' | 'error' | 'loading';
  title: string;
  body?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}

const DEFAULT_ICON: Record<Props['kind'], IconName> = {
  empty: 'paw-outline',
  error: 'cloud-offline-outline',
  loading: 'paw-outline',
};

/** Shared empty / error / loading state so every screen has all three. */
export function StateView({ kind, title, body, icon, actionLabel, onAction }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.container} accessibilityRole={kind === 'error' ? 'alert' : undefined}>
      {kind === 'loading' ? (
        <ActivityIndicator size="large" color={colors.primary} accessibilityLabel={title} />
      ) : (
        <Ionicons
          name={icon ?? DEFAULT_ICON[kind]}
          size={56}
          color={kind === 'error' ? colors.danger : colors.muted}
          accessibilityElementsHidden
        />
      )}
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {body ? <Text style={[styles.body, { color: colors.muted }]}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" style={styles.action} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
  },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginTop: spacing.sm },
  body: { fontSize: 15, textAlign: 'center', lineHeight: 22 },
  action: { marginTop: spacing.md },
});
