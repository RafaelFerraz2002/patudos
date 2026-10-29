import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { spacing, useTheme } from '@/theme';
import { presetToIso, TIME_PRESETS, type TimePreset } from './form-mapping';

type Choice = TimePreset | 'custom';
type PickerStep = 'date' | 'time' | 'ios' | null;

interface Props {
  label: string;
  /** ISO instant. */
  value: string;
  onChange: (iso: string) => void;
  /** Preset the initial value came from (defaults to "now"). */
  initialPreset?: TimePreset;
  /** Earliest instant the custom picker allows (presets are never earlier). */
  minimumDate?: Date;
  error?: string;
  disabled?: boolean;
}

export function formatDateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      date,
    );
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/**
 * "Quando": one-tap presets (agora, há 1 hora, esta manhã, ontem) plus a custom date & time.
 * Android opens the system date dialog and then the time dialog; iOS shows an inline spinner.
 */
export function DateTimeField({
  label,
  value,
  onChange,
  initialPreset = 'now',
  minimumDate,
  error,
  disabled,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [choice, setChoice] = useState<Choice>(initialPreset);
  const [step, setStep] = useState<PickerStep>(null);
  // Date picked in the first Android step, waiting for the time.
  const [draft, setDraft] = useState<Date>(() => new Date(value || Date.now()));

  const pickPreset = (preset: TimePreset) => {
    setChoice(preset);
    setStep(null);
    onChange(presetToIso(preset, new Date()));
  };

  const openCustom = () => {
    setDraft(new Date(value || Date.now()));
    setStep(Platform.OS === 'ios' ? 'ios' : 'date');
  };

  const commit = (date: Date) => {
    const now = new Date();
    let picked = date.getTime() > now.getTime() ? now : date;
    // The Android date dialog honours minimumDate, but the time step can still go below it.
    if (minimumDate && picked.getTime() < minimumDate.getTime()) picked = minimumDate;
    setChoice('custom');
    onChange(picked.toISOString());
  };

  const onAndroidChange = (event: DateTimePickerEvent, date?: Date) => {
    if (event.type !== 'set' || !date) {
      setStep(null);
      return;
    }
    if (step === 'date') {
      const next = new Date(draft);
      next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
      setDraft(next);
      setStep('time');
    } else {
      const next = new Date(draft);
      next.setHours(date.getHours(), date.getMinutes(), 0, 0);
      setStep(null);
      commit(next);
    }
  };

  const formatted = formatDateTime(value, i18n.language);

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={styles.chips}>
        {TIME_PRESETS.map((preset) => (
          <Chip
            key={preset}
            label={t(`alerts.form.${preset}`)}
            selected={choice === preset}
            onPress={() => pickPreset(preset)}
            disabled={disabled}
          />
        ))}
        <Chip
          label={t('alerts.form.customTime')}
          selected={choice === 'custom'}
          onPress={openCustom}
          disabled={disabled}
        />
      </View>

      {step === 'date' || step === 'time' ? (
        <DateTimePicker
          value={draft}
          mode={step}
          maximumDate={step === 'date' ? new Date() : undefined}
          minimumDate={step === 'date' ? minimumDate : undefined}
          onChange={onAndroidChange}
        />
      ) : null}
      {step === 'ios' ? (
        <View style={styles.ios}>
          <DateTimePicker
            value={draft}
            mode="datetime"
            display="spinner"
            maximumDate={new Date()}
            minimumDate={minimumDate}
            locale={i18n.language}
            onChange={(_event, date) => date && setDraft(date)}
            textColor={colors.text}
          />
          <View style={styles.row}>
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => setStep(null)}
              style={styles.flex}
            />
            <Button
              label={t('common.confirm')}
              onPress={() => {
                setStep(null);
                commit(draft);
              }}
              style={styles.flex}
            />
          </View>
        </View>
      ) : null}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.danger }]}>
          {error}
        </Text>
      ) : formatted ? (
        <Text style={[styles.hint, { color: colors.muted }]} accessibilityLiveRegion="polite">
          {choice === 'custom' ? t('alerts.form.customTimeValue', { when: formatted }) : formatted}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  label: { fontSize: 15, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { fontSize: 13, lineHeight: 18 },
  ios: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
