import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCalendarDate, isoToLocalDate, localDateToIso } from '@/lib/format';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { Button } from './Button';
import { ButtonRow } from './ButtonRow';

interface Props {
  label: string;
  /** Calendar day `YYYY-MM-DD`, or null for none. */
  value: string | null;
  onChange: (iso: string | null) => void;
  /** Earliest / latest day the picker allows (`YYYY-MM-DD`). */
  minimumDate?: string;
  maximumDate?: string;
  /** Shown in place of the date when there is none ("Sem data"). */
  emptyLabel: string;
  /** Screen-reader hint of the button ("Escolher data"). */
  pickHint: string;
  /** Adds a "Sem data" button that clears the value. */
  clearable?: boolean;
  clearLabel?: string;
  /** Already-translated error, shown under the field and announced. */
  error?: string;
  disabled?: boolean;
  /** E2E selector of the button; the clear button gets `${testID}-clear`. */
  testID?: string;
}

/**
 * Picks a calendar day (no time). The value stays a `YYYY-MM-DD` string; it becomes a local
 * midnight `Date` only for the system picker (dialog on Android, inline calendar on iOS with
 * Cancelar / Confirmar) and for display, so no day is ever lost to a time zone.
 */
export function DateField({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  emptyLabel,
  pickHint,
  clearable,
  clearLabel,
  error,
  disabled,
  testID,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => (value ? isoToLocalDate(value) : new Date()));
  const shown = value ? formatCalendarDate(value, i18n.language) : emptyLabel;

  const openPicker = () => {
    setDraft(value ? isoToLocalDate(value) : new Date());
    setOpen(true);
  };
  const onAndroidChange = (event: DateTimePickerEvent, date?: Date) => {
    setOpen(false);
    if (event.type === 'set' && date) onChange(localDateToIso(date));
  };
  const bounds = {
    minimumDate: minimumDate ? isoToLocalDate(minimumDate) : undefined,
    maximumDate: maximumDate ? isoToLocalDate(maximumDate) : undefined,
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={styles.row}>
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${shown}`}
          accessibilityHint={pickHint}
          accessibilityState={{ disabled: !!disabled }}
          disabled={disabled}
          onPress={openPicker}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: colors.surface,
              borderColor: error ? colors.danger : colors.borderStrong,
              opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons
            name="calendar-outline"
            size={20}
            color={colors.primary}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Text style={[styles.value, { color: value ? colors.text : colors.muted }]}>{shown}</Text>
        </Pressable>
        {clearable && value ? (
          <Button
            testID={testID ? `${testID}-clear` : undefined}
            label={clearLabel ?? emptyLabel}
            variant="secondary"
            onPress={() => onChange(null)}
            disabled={disabled}
          />
        ) : null}
      </View>

      {open && Platform.OS !== 'ios' ? (
        <DateTimePicker value={draft} mode="date" onChange={onAndroidChange} {...bounds} />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <View style={styles.ios}>
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            locale={i18n.language}
            onChange={(_event, date) => date && setDraft(date)}
            textColor={colors.text}
            accentColor={colors.primary}
            {...bounds}
          />
          <ButtonRow>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setOpen(false)} />
            <Button
              label={t('common.confirm')}
              onPress={() => {
                setOpen(false);
                onChange(localDateToIso(draft));
              }}
            />
          </ButtonRow>
        </View>
      ) : null}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  button: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  value: { fontSize: 16 },
  ios: { gap: spacing.sm },
  error: { fontSize: 13, lineHeight: 18 },
});
