import { type AlertStatus } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useTheme } from '@/theme';

/** "Desaparecido" / "Encontrado" / "Cancelado" pill. */
export function AlertStatusBadge({ status }: { status: AlertStatus }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tint =
    status === 'ACTIVE' ? colors.danger : status === 'FOUND' ? colors.success : colors.muted;
  return (
    <View
      testID="alert-status-badge"
      style={[styles.badge, { borderColor: tint, backgroundColor: colors.surface }]}
    >
      <Text style={[styles.text, { color: tint }]}>{t(`alerts.status.${status}`)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
  },
  text: { fontSize: 13, fontWeight: '700' },
});
