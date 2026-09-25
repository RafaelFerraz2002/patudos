import { type Locale, LOCALES } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

interface Props {
  value: Locale;
  onChange: (locale: Locale) => void;
  disabled?: boolean;
}

const LABEL_KEY: Record<Locale, string> = {
  'pt-PT': 'auth.editProfile.localePt',
  en: 'auth.editProfile.localeEn',
};

/** Segmented radio group for the account language. */
export function LocalePicker({ value, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{t('auth.fields.locale')}</Text>
      <View
        accessibilityRole="radiogroup"
        style={[styles.group, { borderColor: colors.border, backgroundColor: colors.surface }]}
      >
        {LOCALES.map((locale) => {
          const selected = locale === value;
          return (
            <Pressable
              key={locale}
              accessibilityRole="radio"
              accessibilityLabel={t(LABEL_KEY[locale])}
              accessibilityState={{ checked: selected, disabled: !!disabled }}
              disabled={disabled}
              onPress={() => onChange(locale)}
              style={[styles.option, selected && { backgroundColor: colors.primary }]}
            >
              <Text
                style={[
                  styles.optionText,
                  { color: selected ? colors.onPrimary : colors.text },
                  selected && styles.optionTextSelected,
                ]}
              >
                {t(LABEL_KEY[locale])}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.note, { color: colors.muted }]}>{t('auth.editProfile.localeNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { fontSize: 15, fontWeight: '600' },
  group: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  option: { flex: 1, minHeight: MIN_TOUCH + 4, alignItems: 'center', justifyContent: 'center' },
  optionText: { fontSize: 15 },
  optionTextSelected: { fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 18 },
});
