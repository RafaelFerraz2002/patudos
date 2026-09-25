import {
  ANIMAL_MAX_PHOTOS,
  COLORS,
  type Color,
  type CreateAnimalBody,
  SEX,
  SIZE,
  SPECIES,
  type Species,
} from '@patudos/shared';
import { type PropsWithChildren, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { PhotoGrid } from '@/components/ui/PhotoGrid';
import { Select, type SelectOption } from '@/components/ui/Select';
import { radius, spacing, useTheme } from '@/theme';
import {
  type AnimalFormValues,
  emptyForm,
  type FieldErrors,
  type FormField,
  MAX_COLORS,
  type NeuteredChoice,
  toggleColor,
  validateForm,
} from './form-mapping';
import { breedName } from './labels';
import { useBreeds } from './queries';
import { usePhotoUploads } from './use-photo-uploads';

export interface AnimalFormSubmit {
  body: CreateAnimalBody;
  /** Uploaded photo ids in display order. */
  photoIds: string[];
}

interface Props {
  mode: 'create' | 'edit';
  initial?: AnimalFormValues;
  submitting: boolean;
  /** Field errors coming back from the API (422). */
  apiFieldErrors?: FieldErrors;
  /** Translated, non-field error from the API. */
  apiError?: string | null;
  onSubmit: (data: AnimalFormSubmit) => void;
}

const NEUTERED_CHOICES: NeuteredChoice[] = ['yes', 'no', 'unknown'];
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const NONE_KEY = 'none';

export function AnimalForm({
  mode,
  initial,
  submitting,
  apiFieldErrors,
  apiError,
  onSubmit,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [values, setValues] = useState<AnimalFormValues>(() => initial ?? emptyForm());
  const [localErrors, setLocalErrors] = useState<FieldErrors>({});
  const uploads = usePhotoUploads(values.photos, ANIMAL_MAX_PHOTOS);

  const errors: FieldErrors = { ...apiFieldErrors, ...localErrors };
  const set = <K extends keyof AnimalFormValues>(key: K, value: AnimalFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setLocalErrors((e) => (key in e ? { ...e, [key]: undefined } : e));
  };
  const errorText = (field: FormField) =>
    errors[field]
      ? t(`animals.form.errors.${errors[field]}`, { max: ANIMAL_MAX_PHOTOS })
      : undefined;

  const showBreed = values.species !== 'OTHER';
  const breeds = useBreeds(showBreed ? values.species : undefined);
  const breedOptions = useMemo<SelectOption[]>(
    () => [
      { key: NONE_KEY, label: t('animals.form.breedNone') },
      ...(breeds.data ?? []).map((b) => ({
        key: String(b.id),
        label: breedName(b, i18n.language),
      })),
    ],
    [breeds.data, i18n.language, t],
  );
  const monthOptions = useMemo<SelectOption[]>(
    () => [
      { key: NONE_KEY, label: t('animals.form.birthMonthNone') },
      ...MONTHS.map((m) => ({ key: m, label: t(`animals.months.${m}`) })),
    ],
    [t],
  );

  const onSpeciesChange = (species: Species) => {
    setValues((v) => ({ ...v, species, breedId: null }));
  };

  const submit = () => {
    const merged: AnimalFormValues = { ...values, photos: uploads.photos };
    const result = validateForm(merged, { mode });
    if (!result.ok) {
      setLocalErrors(result.errors);
      return;
    }
    setLocalErrors({});
    onSubmit({ body: result.body, photoIds: uploads.photos.map((p) => p.id) });
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
  ];
  const errorBorder = (field: FormField) => (errors[field] ? { borderColor: colors.danger } : null);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Field
          label={t('animals.form.photos')}
          hint={t('animals.form.photosHint', { max: ANIMAL_MAX_PHOTOS })}
          error={errorText('photoIds')}
        >
          {uploads.permissionPrompt ? (
            <View
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityRole="alert"
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                {t('animals.photos.permissionTitle')}
              </Text>
              <Text style={[styles.cardBody, { color: colors.muted }]}>
                {uploads.permissionPrompt === 'blocked'
                  ? t('animals.photos.permissionBlockedBody')
                  : t('animals.photos.permissionBody')}
              </Text>
              <View style={styles.row}>
                <Button
                  label={t('common.cancel')}
                  variant="secondary"
                  onPress={uploads.dismissPermission}
                  style={styles.flex}
                />
                <Button
                  label={
                    uploads.permissionPrompt === 'blocked'
                      ? t('animals.photos.permissionOpenSettings')
                      : t('animals.photos.permissionContinue')
                  }
                  onPress={() => void uploads.confirmPermission()}
                  style={styles.flex}
                />
              </View>
            </View>
          ) : null}
          <PhotoGrid
            tiles={uploads.tiles}
            max={ANIMAL_MAX_PHOTOS}
            onAdd={() => void uploads.add()}
            onRemove={uploads.remove}
            onRetry={uploads.retry}
            disabled={submitting}
            labels={{
              add: t('animals.photos.add'),
              remove: t('animals.photos.remove'),
              retry: t('animals.photos.retry'),
              uploading: t('animals.photos.uploading'),
              failed: t('animals.photos.failed'),
              tile: (index, total) => t('animals.photos.gallery', { index, total }),
            }}
          />
        </Field>

        <Field label={t('animals.form.name')} error={errorText('name')}>
          <TextInput
            value={values.name}
            onChangeText={(text) => set('name', text)}
            placeholder={t('animals.form.namePlaceholder')}
            placeholderTextColor={colors.muted}
            accessibilityLabel={t('animals.form.name')}
            maxLength={40}
            autoCapitalize="words"
            returnKeyType="next"
            style={[inputStyle, errorBorder('name')]}
            editable={!submitting}
          />
        </Field>

        <Field label={t('animals.form.species')} error={errorText('species')}>
          <View style={styles.chips}>
            {SPECIES.map((species) => (
              <Chip
                key={species}
                label={t(`animals.species.${species}`)}
                selected={values.species === species}
                onPress={() => onSpeciesChange(species)}
                disabled={submitting}
              />
            ))}
          </View>
        </Field>

        {showBreed ? (
          <Field label={t('animals.form.breed')} error={errorText('breedId')}>
            <Select
              label={t('animals.form.breed')}
              value={values.breedId === null ? NONE_KEY : String(values.breedId)}
              options={breedOptions}
              onChange={(key) => set('breedId', key === NONE_KEY ? null : Number(key))}
              placeholder={t('animals.form.breedNone')}
              searchPlaceholder={t('animals.form.breedSearch')}
              emptyText={t('animals.form.breedEmpty')}
              closeLabel={t('common.back')}
              loading={breeds.isPending}
              loadingText={t('common.loading')}
              error={breeds.isError}
              errorText={t('animals.form.breedError')}
              retryLabel={t('common.retry')}
              onRetry={() => void breeds.refetch()}
              disabled={submitting}
            />
          </Field>
        ) : null}

        <Field label={t('animals.form.sex')} error={errorText('sex')}>
          <View style={styles.chips}>
            {SEX.map((sex) => (
              <Chip
                key={sex}
                label={t(`animals.sex.${sex}`)}
                selected={values.sex === sex}
                onPress={() => set('sex', sex)}
                disabled={submitting}
              />
            ))}
          </View>
        </Field>

        <Field
          label={t('animals.form.birth')}
          error={errorText('birthYear') ?? errorText('birthMonth')}
        >
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={[styles.subLabel, { color: colors.muted }]}>
                {t('animals.form.birthYear')}
              </Text>
              <TextInput
                value={values.birthYear}
                onChangeText={(text) => set('birthYear', text.replace(/\D/g, '').slice(0, 4))}
                placeholder={t('animals.form.birthYearPlaceholder')}
                placeholderTextColor={colors.muted}
                accessibilityLabel={t('animals.form.birthYear')}
                keyboardType="number-pad"
                maxLength={4}
                style={[inputStyle, errorBorder('birthYear')]}
                editable={!submitting}
              />
            </View>
            <View style={[styles.flex, styles.monthColumn]}>
              <Text style={[styles.subLabel, { color: colors.muted }]}>
                {t('animals.form.birthMonth')}
              </Text>
              <Select
                label={t('animals.form.birthMonth')}
                value={values.birthMonth === '' ? NONE_KEY : values.birthMonth}
                options={monthOptions}
                onChange={(key) => set('birthMonth', key === NONE_KEY ? '' : key)}
                placeholder={t('animals.form.birthMonthNone')}
                emptyText={t('animals.form.birthMonthNone')}
                closeLabel={t('common.back')}
                loadingText={t('common.loading')}
                disabled={submitting}
              />
            </View>
          </View>
        </Field>

        <Field label={t('animals.form.size')} error={errorText('size')}>
          <View style={styles.chips}>
            {SIZE.map((size) => (
              <Chip
                key={size}
                label={t(`animals.size.${size}`)}
                selected={values.size === size}
                onPress={() => set('size', size)}
                disabled={submitting}
              />
            ))}
          </View>
        </Field>

        <Field
          label={t('animals.form.colors')}
          hint={t('animals.form.colorsHint', { max: MAX_COLORS })}
          error={errorText('colors')}
        >
          <View style={styles.chips}>
            {COLORS.map((color: Color) => {
              const selected = values.colors.includes(color);
              return (
                <Chip
                  key={color}
                  label={t(`animals.colors.${color}`)}
                  selected={selected}
                  onPress={() => set('colors', toggleColor(values.colors, color))}
                  disabled={submitting || (!selected && values.colors.length >= MAX_COLORS)}
                />
              );
            })}
          </View>
        </Field>

        <Field label={t('animals.form.marks')} error={errorText('distinctiveMarks')}>
          <TextInput
            value={values.distinctiveMarks}
            onChangeText={(text) => set('distinctiveMarks', text)}
            placeholder={t('animals.form.marksPlaceholder')}
            placeholderTextColor={colors.muted}
            accessibilityLabel={t('animals.form.marks')}
            multiline
            maxLength={500}
            textAlignVertical="top"
            style={[inputStyle, styles.multiline, errorBorder('distinctiveMarks')]}
            editable={!submitting}
          />
        </Field>

        <Field label={t('animals.form.neutered')} error={errorText('neutered')}>
          <View style={styles.chips}>
            {NEUTERED_CHOICES.map((choice) => (
              <Chip
                key={choice}
                label={t(`animals.neutered.${choice}`)}
                selected={values.neutered === choice}
                onPress={() => set('neutered', choice)}
                disabled={submitting}
              />
            ))}
          </View>
        </Field>

        <Field
          label={t('animals.form.microchip')}
          hint={t('animals.form.microchipHint')}
          error={errorText('microchip')}
        >
          <TextInput
            value={values.microchip}
            onChangeText={(text) => set('microchip', text.replace(/\D/g, '').slice(0, 15))}
            placeholder={t('animals.form.microchipPlaceholder')}
            placeholderTextColor={colors.muted}
            accessibilityLabel={t('animals.form.microchip')}
            accessibilityHint={t('animals.form.microchipHint')}
            keyboardType="number-pad"
            maxLength={15}
            style={[inputStyle, errorBorder('microchip')]}
            editable={!submitting}
          />
        </Field>

        {apiError ? (
          <Text style={[styles.apiError, { color: colors.danger }]} accessibilityRole="alert">
            {apiError}
          </Text>
        ) : null}
        {uploads.uploading ? (
          <Text style={[styles.hint, { color: colors.muted }]}>
            {t('animals.form.waitUploads')}
          </Text>
        ) : null}
        <Button
          label={mode === 'create' ? t('animals.form.create') : t('animals.form.save')}
          onPress={submit}
          loading={submitting}
          disabled={uploads.uploading}
          style={styles.submit}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

interface FieldProps extends PropsWithChildren {
  label: string;
  hint?: string;
  error?: string;
}

function Field({ label, hint, error, children }: FieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]} accessibilityRole="header">
        {label}
      </Text>
      {children}
      {error ? (
        <Text style={[styles.error, { color: colors.danger }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  field: { gap: spacing.sm },
  label: { fontSize: 16, fontWeight: '700' },
  subLabel: { fontSize: 13, marginBottom: spacing.xs },
  hint: { fontSize: 13, lineHeight: 18 },
  error: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
  },
  multiline: { minHeight: 96 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  monthColumn: { flex: 1.4 },
  card: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardBody: { fontSize: 14, lineHeight: 20 },
  apiError: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  submit: { marginTop: spacing.sm },
});
