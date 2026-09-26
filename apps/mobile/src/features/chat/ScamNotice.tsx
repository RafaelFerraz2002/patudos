import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '@/theme';

/** Pinned at the top of every conversation (PLAN §1): never pay upfront, never share bank data. */
export function ScamNotice() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[styles.box, { backgroundColor: colors.surface, borderBottomColor: colors.danger }]}
    >
      <Ionicons
        name="shield-checkmark-outline"
        size={20}
        color={colors.danger}
        accessibilityElementsHidden
      />
      <Text style={[styles.text, { color: colors.text }]}>{t('chat.scamWarning')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 2,
  },
  text: { flex: 1, fontSize: 13, lineHeight: 18 },
});
