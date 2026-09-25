import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useHealth } from '@/features/health/use-health';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

/** Small connectivity pill used while the real feed does not exist yet. */
export function ApiStatus() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const health = useHealth();

  const state = health.isPending ? 'checking' : health.data?.status === 'ok' ? 'ok' : 'down';
  const label =
    state === 'checking'
      ? t('status.checking')
      : state === 'ok'
        ? t('status.apiOk')
        : t('status.apiDown');
  const dot = state === 'checking' ? colors.muted : state === 'ok' ? colors.success : colors.danger;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('common.retry')}
      onPress={() => void health.refetch()}
      style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={[styles.text, { color: colors.text }]}>{label}</Text>
      {health.data?.version ? (
        <Text style={[styles.text, { color: colors.muted }]}>v{health.data.version}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignSelf: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { fontSize: 14 },
});
