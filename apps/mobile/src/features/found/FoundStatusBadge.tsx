import { type FoundReportStatus } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useTheme } from '@/theme';

/** "Por reencontrar" / "Reencontrado" / "Fechado" pill. */
export function FoundStatusBadge({ status }: { status: FoundReportStatus }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tint =
    status === 'OPEN' ? colors.primary : status === 'REUNITED' ? colors.success : colors.muted;
  return (
    <View
      testID="found-status-badge"
      style={[styles.badge, { borderColor: tint, backgroundColor: colors.surface }]}
    >
      <Text style={[styles.text, { color: tint }]}>{t(`found.status.${status}`)}</Text>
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
