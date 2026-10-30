import { type AlertStatus, type Sex } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { sexContext } from '@/i18n/sex-context';
import { radius, spacing, useTheme } from '@/theme';

/** "Desaparecido(a)" / "Encontrado(a)" / "Cancelado" pill, in the animal's gender. */
export function AlertStatusBadge({ status, sex }: { status: AlertStatus; sex?: Sex | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tint =
    status === 'ACTIVE' ? colors.danger : status === 'FOUND' ? colors.success : colors.muted;
  return (
    <View
      testID="alert-status-badge"
      style={[styles.badge, { borderColor: tint, backgroundColor: colors.surface }]}
    >
      <Text style={[styles.text, { color: tint }]}>
        {t(`alerts.status.${status}`, { context: sexContext(sex) })}
      </Text>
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
