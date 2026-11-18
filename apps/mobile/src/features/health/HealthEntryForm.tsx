import { Ionicons } from '@expo/vector-icons';
import {
  addDaysIso,
  HEALTH_ENTRY_TYPE_LIST,
  HEALTH_MIN_DATE,
  HEALTH_NEXT_DUE_MAX_YEARS,
  HEALTH_NOTES_MAX,
  HEALTH_SERIES_BY_TYPE_ONLY,
  HEALTH_TITLE_MAX,
  type HealthEntry,
  type HealthEntryType,
  healthSeriesKey,
  localTodayIso,
} from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { ButtonRow } from '@/components/ui/ButtonRow';
import { Chip } from '@/components/ui/Chip';
import { DateField } from '@/components/ui/DateField';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { Section } from '@/components/ui/Section';
import { TextArea } from '@/components/ui/TextArea';
import { TextField } from '@/components/ui/TextField';
import { formatCalendarDate } from '@/lib/format';
import { askForPushAt } from '@/notifications/push-prompt';
import { radius, spacing, useTheme } from '@/theme';
import { describeHealthError, isEntryGone } from './api-errors';
import {
  addMonthsIso,
  type FieldMessage,
  type HealthFieldErrors,
  type HealthFormField,
  type HealthFormValues,
  type NextDueMode,
  nextDueFor,
  toUpdateBody,
  validateHealthForm,
} from './form-mapping';
import { HEALTH_TYPE_ICON } from './labels';
import {
  useCreateHealthEntry,
  useDeleteHealthEntry,
  useUpcomingHealth,
  useUpdateHealthEntry,
} from './queries';

const NEXT_DUE_MODES: readonly NextDueMode[] = [
  'oneMonth',
  'threeMonths',
  'oneYear',
  'other',
  'none',
];

interface Props {
  animalId: string;
  /** Captured once: background refetches never reset what is being typed. */
  initial: HealthFormValues;
  /** Editing this entry: the type is fixed (R4), plus "Já não é preciso" and "Apagar registo". */
  entry?: HealthEntry;
}

/**
 * Add or edit a health booklet entry: type, date, title (or weight in kg with a decimal comma),
 * the next date (presets from the entry's date) and notes. Checked locally with the shared rules
 * before sending; a 422 lands under the same fields. Not queued offline (R15).
 */
export function HealthEntryForm({ animalId, initial, entry }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const create = useCreateHealthEntry(animalId);
  const update = useUpdateHealthEntry(animalId, entry?.id ?? '');
  const remove = useDeleteHealthEntry(animalId, entry?.id ?? '');
  const today = localTodayIso(new Date());

  const [values, setValues] = useState<HealthFormValues>(initial);
  const [errors, setErrors] = useState<HealthFieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isWeight = values.type === 'WEIGHT';
  const saving = create.isPending || update.isPending;
  const busy = saving || remove.isPending;
  const message = (m: FieldMessage | undefined) => (m ? t(m.key, m.params) : undefined);
  const set = <K extends keyof HealthFormValues>(
    key: K,
    value: HealthFormValues[K],
    field?: HealthFormField,
  ) => {
    if (field) setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
    setValues((v) => ({ ...v, [key]: value }));
  };

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/animals/[id]', params: { id: animalId, tab: 'health' } });
  };

  const submit = (override?: Partial<HealthFormValues>) => {
    const next = override ? { ...values, ...override } : values;
    if (override) setValues(next);
    setApiError(null);
    const result = validateHealthForm(next, today);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    const onError = (err: unknown) => {
      const described = describeHealthError(err, t);
      setErrors(described.fieldErrors);
      setApiError(described.message);
    };
    if (entry) {
      update.mutate(toUpdateBody(result.body), { onSuccess: leave, onError });
      return;
    }
    create.mutate(result.body, {
      onSuccess: (created) => {
        // Its reminder is a push: ask, with the reason, if push is still undecided (R14).
        const remindersOn = (me.data ?? sessionUser)?.healthReminders !== false;
        if (created.nextDueAt && remindersOn) void askForPushAt('healthReminder');
        leave();
      },
      onError,
    });
  };

  const confirmDelete = () => {
    setDeleteError(null);
    remove.mutate(undefined, {
      onSuccess: leave,
      // Already deleted on another phone: nothing left to do here.
      onError: (err) =>
        isEntryGone(err)
          ? leave()
          : setDeleteError(describeHealthError(err, t, 'health.form.deleteError').message),
    });
  };

  const pickNextDue = (mode: NextDueMode) => {
    setErrors((e) => (e.nextDueAt ? { ...e, nextDueAt: undefined } : e));
    setValues((v) => ({
      ...v,
      nextDueMode: mode,
      // "Outra data" starts from what was shown, so the picker opens near it.
      nextDueOther:
        mode === 'other'
          ? (v.nextDueOther ?? nextDueFor(v) ?? addMonthsIso(v.date, 1))
          : v.nextDueOther,
    }));
  };

  const nextDue = nextDueFor(values);
  const nextDueHint = nextDue
    ? t(nextDue < today ? 'health.form.nextDue.past' : 'health.list.next', {
        date: formatCalendarDate(nextDue, i18n.language),
      })
    : undefined;
  const typeLabel = t(`health.type.${values.type}`);

  return (
    <FormScreen>
      {entry ? (
        <Section title={t('health.form.type')}>
          <View
            testID="health-type-fixed"
            style={styles.fixedType}
            accessible
            accessibilityLabel={`${t('health.form.type')}: ${typeLabel}`}
          >
            <Ionicons
              name={HEALTH_TYPE_ICON[values.type]}
              size={22}
              color={colors.primary}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <Text style={[styles.fixedTypeText, { color: colors.text }]}>{typeLabel}</Text>
          </View>
        </Section>
      ) : (
        <Section title={t('health.form.type')}>
          <View style={styles.chips}>
            {HEALTH_ENTRY_TYPE_LIST.map((type) => (
              <Chip
                key={type}
                testID={`health-type-${type}`}
                label={t(`health.type.${type}`)}
                selected={values.type === type}
                onPress={() => {
                  setErrors({});
                  set('type', type);
                }}
                disabled={busy}
              />
            ))}
          </View>
        </Section>
      )}

      <DateField
        testID="health-date"
        label={t('health.form.date')}
        value={values.date}
        onChange={(iso) => set('date', iso ?? today, 'date')}
        minimumDate={HEALTH_MIN_DATE}
        maximumDate={today}
        emptyLabel={t('health.form.noDate')}
        pickHint={t('health.form.pickDate')}
        error={message(errors.date)}
        disabled={busy}
      />

      {isWeight ? (
        <TextField
          testID="health-weight"
          label={`${t('health.form.weight')} (${t('health.form.weightUnit')})`}
          value={values.weight}
          onChangeText={(text) => set('weight', text, 'weightKg')}
          keyboardType="decimal-pad"
          placeholder={t('health.form.weightPlaceholder')}
          maxLength={8}
          error={message(errors.weightKg)}
          editable={!busy}
        />
      ) : (
        <TextField
          testID="health-title"
          label={t(`health.titleLabel.${values.type}`)}
          value={values.title}
          onChangeText={(text) => set('title', text, 'title')}
          placeholder={t(`health.titlePlaceholder.${values.type}`)}
          maxLength={HEALTH_TITLE_MAX}
          autoCapitalize="sentences"
          error={message(errors.title)}
          editable={!busy}
        />
      )}

      {entry ? null : (
        <PendingSeriesChips
          animalId={animalId}
          type={values.type}
          title={values.title}
          onPick={(title) => set('title', title, 'title')}
          disabled={busy}
        />
      )}

      {isWeight ? null : (
        <Section
          title={t('health.form.nextDue.label')}
          hint={nextDueHint}
          error={message(errors.nextDueAt)}
        >
          <View testID="health-next-due" style={styles.chips}>
            {NEXT_DUE_MODES.map((mode) => (
              <Chip
                key={mode}
                testID={`health-next-due-${mode}`}
                label={t(`health.form.nextDue.${mode}`)}
                selected={values.nextDueMode === mode}
                onPress={() => pickNextDue(mode)}
                disabled={busy}
              />
            ))}
          </View>
          {values.nextDueMode === 'other' ? (
            <DateField
              testID="health-next-due-date"
              label={t('health.form.nextDue.other')}
              value={values.nextDueOther}
              onChange={(iso) => set('nextDueOther', iso, 'nextDueAt')}
              minimumDate={addDaysIso(values.date, 1)}
              maximumDate={addMonthsIso(values.date, 12 * HEALTH_NEXT_DUE_MAX_YEARS)}
              emptyLabel={t('health.form.noDate')}
              pickHint={t('health.form.pickDate')}
              disabled={busy}
            />
          ) : null}
        </Section>
      )}

      <TextArea
        testID="health-notes"
        label={t('health.form.notes')}
        value={values.notes}
        onChangeText={(text) => set('notes', text, 'notes')}
        placeholder={t('health.form.notesPlaceholder')}
        maxLength={HEALTH_NOTES_MAX}
        error={message(errors.notes)}
        editable={!busy}
        minLines={3}
      />

      {apiError ? <Notice kind="error" text={apiError} /> : null}

      <Button
        testID="health-save"
        label={t('health.form.save')}
        onPress={() => submit()}
        loading={saving}
        disabled={remove.isPending}
      />

      {entry?.pending && entry.nextDueAt ? (
        <Button
          testID="health-not-needed"
          label={t('health.form.notNeeded')}
          variant="secondary"
          onPress={() => submit({ nextDueMode: 'none', nextDueOther: null })}
          disabled={busy}
        />
      ) : null}

      {entry ? (
        confirmingDelete ? (
          <View
            style={[
              styles.confirm,
              { backgroundColor: colors.surface, borderColor: colors.danger },
            ]}
            accessibilityRole="alert"
          >
            <Text style={[styles.confirmTitle, { color: colors.text }]}>
              {t('health.form.deleteConfirmTitle')}
            </Text>
            <Text style={[styles.confirmBody, { color: colors.muted }]}>
              {t('health.form.deleteConfirmBody')}
            </Text>
            {deleteError ? (
              <Text style={[styles.confirmBody, { color: colors.danger }]}>{deleteError}</Text>
            ) : null}
            <ButtonRow>
              <Button
                label={t('health.form.cancel')}
                variant="secondary"
                onPress={() => setConfirmingDelete(false)}
                disabled={remove.isPending}
              />
              <Button
                testID="health-delete-confirm"
                label={t('health.form.deleteConfirm')}
                onPress={confirmDelete}
                loading={remove.isPending}
                style={{ backgroundColor: colors.danger, borderColor: colors.danger }}
              />
            </ButtonRow>
          </View>
        ) : (
          // Deleting is never next to saving: its own red button, apart, at the end.
          <Button
            testID="health-delete"
            label={t('health.form.delete')}
            accessibilityLabel={t('health.form.deleteA11y', {
              title: entry.title ?? typeLabel,
            })}
            variant="danger"
            onPress={() => setConfirmingDelete(true)}
            disabled={saving}
            style={styles.deleteAction}
          />
        )
      ) : null}
    </FormScreen>
  );
}

/** Types whose series is the title (vaccines, visits, medication, external deworming): the title decides what closes. */
function titleKeysSeries(type: HealthEntryType): boolean {
  return type !== 'WEIGHT' && !(HEALTH_SERIES_BY_TYPE_ONLY as readonly string[]).includes(type);
}

/**
 * New entry: this animal's pending titles of the chosen type, one tap to reuse the exact name —
 * "Raiva" typed as "Vacina da raiva" would open a second series and leave the old date overdue.
 */
function PendingSeriesChips({
  animalId,
  type,
  title,
  onPick,
  disabled,
}: {
  animalId: string;
  type: HealthEntryType;
  title: string;
  onPick: (title: string) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const upcoming = useUpcomingHealth(animalId);
  if (!titleKeysSeries(type)) return null;
  const current = healthSeriesKey(type, title);
  const titles = new Map<string, string>();
  for (const item of (upcoming.data?.pages ?? []).flatMap((p) => p.items)) {
    if (item.type !== type || !item.title) continue;
    const key = healthSeriesKey(type, item.title);
    if (!titles.has(key)) titles.set(key, item.title);
  }
  if (titles.size === 0) return null;
  return (
    <Section title={t('health.form.pendingSeries')} hint={t('health.form.pendingSeriesHint')}>
      <View testID="health-pending-series" style={styles.chips}>
        {[...titles].map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            selected={key === current}
            onPress={() => onPick(label)}
            disabled={disabled}
          />
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  fixedType: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fixedTypeText: { fontSize: 16, fontWeight: '600' },
  deleteAction: { marginTop: spacing.xl },
  confirm: {
    marginTop: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  confirmTitle: { fontSize: 17, fontWeight: '700' },
  confirmBody: { fontSize: 14, lineHeight: 20 },
});
