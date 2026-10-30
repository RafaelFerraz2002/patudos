import {
  COLORS,
  CUSTODY,
  FOUND_MAX_PHOTOS,
  FOUND_NOTE_MAX,
  SEX,
  SIZE,
  SPECIES,
} from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ButtonRow } from '@/components/ui/ButtonRow';
import { Chip } from '@/components/ui/Chip';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { PhotoGrid } from '@/components/ui/PhotoGrid';
import { Section } from '@/components/ui/Section';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { TextArea } from '@/components/ui/TextArea';
import { DateTimeField } from '@/features/alerts/DateTimeField';
import { type FieldMessage } from '@/features/alerts/form-mapping';
import { LocationPicker } from '@/features/alerts/LocationPicker';
import { usePinLocation } from '@/features/alerts/use-pin-location';
import { usePhotoUploads } from '@/features/animals/use-photo-uploads';
import { LocationCard } from '@/features/feed/LocationCard';
import { FoundGuidanceCard } from '@/features/places/FoundGuidanceCard';
import { askForPushAt } from '@/notifications/push-prompt';
import { radius, spacing, useTheme } from '@/theme';
import { describeFoundError } from './api-errors';
import {
  emptyFoundForm,
  type FoundField,
  type FoundFieldErrors,
  type FoundFormValues,
  toggleFoundColor,
  validateFoundForm,
} from './form-mapping';
import { useCreateFoundReport } from './queries';

/**
 * "Encontrei um animal": a photo first, then species, size, colours, where, sex, where the animal
 * is now and when. Defaults (now, current position, with me) keep the common case to a few taps.
 */
export function FoundForm() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const create = useCreateFoundReport();
  const pin = usePinLocation();
  const uploads = usePhotoUploads([], FOUND_MAX_PHOTOS);

  const [values, setValues] = useState<FoundFormValues>(() => emptyFoundForm());
  const [errors, setErrors] = useState<FoundFieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  const message = (m: FieldMessage | undefined) => (m ? t(m.key, m.params) : undefined);
  const clearError = (field: FoundField) =>
    setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
  const set = <K extends keyof FoundFormValues & FoundField>(key: K, value: FoundFormValues[K]) => {
    clearError(key);
    setValues((v) => ({ ...v, [key]: value }));
  };

  const toggleColor = (color: (typeof COLORS)[number]) => {
    const next = toggleFoundColor(values.colors, color);
    if (!next) {
      setErrors((e) => ({ ...e, colors: { key: 'found.form.errors.colors' } }));
      return;
    }
    set('colors', next);
  };

  const submit = () => {
    setApiError(null);
    if (uploads.uploading) {
      setErrors((e) => ({ ...e, photoIds: { key: 'found.form.errors.photosUploading' } }));
      return;
    }
    const photoIds = uploads.photos.map((p) => p.id);
    const result = validateFoundForm({ ...values, location: pin.pin }, photoIds);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(
      { body: result.body, localPhotoUris: uploads.entries.map((e) => e.localUri) },
      {
        onSuccess: (outcome) => {
          // Matches and the owner's messages only reach the finder in time as pushes (PROD-01).
          void askForPushAt('foundReport');
          if (outcome.queued) {
            setQueued(true);
            return;
          }
          router.replace({
            pathname: '/found/[id]',
            params: { id: outcome.result.report.id, fresh: '1' },
          });
        },
        onError: (err) => {
          const described = describeFoundError(err, t);
          setErrors(described.fieldErrors);
          setApiError(described.message);
        },
      },
    );
  };

  const submitting = create.isPending;
  const locked = submitting || queued;

  return (
    <FormScreen>
      {/* The photo first: it is what the owner recognises (PROD-19). */}
      <Section
        title={t('found.form.photos')}
        hint={t('found.form.photosHint', { max: FOUND_MAX_PHOTOS })}
        error={message(errors.photoIds)}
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
            <ButtonRow>
              <Button
                label={t('common.cancel')}
                variant="secondary"
                onPress={uploads.dismissPermission}
              />
              <Button
                label={
                  uploads.permissionPrompt === 'blocked'
                    ? t('animals.photos.permissionOpenSettings')
                    : t('animals.photos.permissionContinue')
                }
                onPress={() => void uploads.confirmPermission()}
              />
            </ButtonRow>
          </View>
        ) : null}
        <PhotoGrid
          tiles={uploads.tiles}
          max={FOUND_MAX_PHOTOS}
          onAdd={() => {
            clearError('photoIds');
            void uploads.add();
          }}
          onRemove={uploads.remove}
          onRetry={uploads.retry}
          disabled={locked}
          labels={{
            add: t('animals.photos.add'),
            remove: t('animals.photos.remove'),
            retry: t('animals.photos.retry'),
            uploading: t('animals.photos.uploading'),
            failed: t('animals.photos.failed'),
            tile: (index, total) => t('animals.photos.gallery', { index, total }),
          }}
        />
      </Section>

      <Section title={t('found.form.species')} error={message(errors.species)}>
        <View style={styles.chips}>
          {SPECIES.map((species) => (
            <Chip
              key={species}
              testID={`found-species-${species}`}
              label={t(`animals.species.${species}`)}
              selected={values.species === species}
              onPress={() => set('species', species)}
              disabled={locked}
            />
          ))}
        </View>
      </Section>

      <Section title={t('found.form.size')} error={message(errors.size)}>
        <View style={styles.chips}>
          {SIZE.map((size) => (
            <Chip
              key={size}
              testID={`found-size-${size}`}
              label={t(`animals.size.${size}`)}
              selected={values.size === size}
              onPress={() => set('size', size)}
              disabled={locked}
            />
          ))}
        </View>
      </Section>

      <Section title={t('found.form.colors')} error={message(errors.colors)}>
        <View style={styles.chips}>
          {COLORS.map((color) => (
            <Chip
              key={color}
              testID={`found-color-${color}`}
              label={t(`animals.colors.${color}`)}
              selected={values.colors.includes(color)}
              onPress={() => toggleColor(color)}
              disabled={locked}
            />
          ))}
        </View>
      </Section>

      <Section title={t('found.form.where')}>
        {pin.showLocationCard ? (
          <LocationCard
            location={pin.location}
            idleBody={t('alerts.form.locationBody')}
            onDismiss={pin.dismissAsk}
          />
        ) : null}
        <LocationPicker
          value={pin.pin}
          onChange={(value) => {
            clearError('location');
            pin.onChange(value);
          }}
          hint={t('alerts.form.pinHint')}
          warning={t('found.form.locationNote')}
          error={message(errors.location)}
          useMyLocationLabel={t('common.useMyLocation')}
          onUseMyLocation={() => {
            clearError('location');
            pin.locateMe();
          }}
          locating={pin.locating}
          disabled={locked}
        />
      </Section>

      <Section title={t('found.form.sex')} error={message(errors.sex)}>
        <View style={styles.chips}>
          {SEX.map((sex) => (
            <Chip
              key={sex}
              testID={`found-sex-${sex}`}
              label={t(`animals.sex.${sex}`)}
              selected={values.sex === sex}
              onPress={() => set('sex', sex)}
              disabled={locked}
            />
          ))}
        </View>
      </Section>

      <Section title={t('found.form.custody')} error={message(errors.custody)}>
        <SegmentedControl
          segments={CUSTODY.map((custody) => ({
            key: custody,
            label: t(`found.form.custody${custody}`),
          }))}
          value={values.custody}
          onChange={(custody) => {
            if (!locked) set('custody', custody);
          }}
          accessibilityLabel={t('found.form.custody')}
          testID="found-custody"
          disabled={locked}
        />
      </Section>

      <DateTimeField
        label={t('found.form.foundAt')}
        value={values.foundAt}
        onChange={(iso) => set('foundAt', iso)}
        error={message(errors.foundAt)}
        disabled={locked}
      />

      <TextArea
        testID="found-note"
        label={t('found.form.note')}
        value={values.note}
        onChangeText={(text) => set('note', text)}
        placeholder={t('found.form.notePlaceholder')}
        helper={t('found.form.notePublicHint')}
        maxLength={FOUND_NOTE_MAX}
        counter={t('social.composer.counter', { count: values.note.length, max: FOUND_NOTE_MAX })}
        error={message(errors.note)}
        editable={!locked}
        minLines={3}
      />

      {apiError ? <Notice kind="error" text={apiError} /> : null}

      {queued ? (
        <>
          <Notice kind="info" text={t('found.form.queued')} />
          {/* The pin is required, so a queued report always has one; offline the list waits (R10). */}
          {pin.pin ? <FoundGuidanceCard point={pin.pin} custody={values.custody} /> : null}
          <Button label={t('common.back')} onPress={() => router.back()} />
        </>
      ) : (
        <Button
          testID="found-submit"
          label={submitting ? t('found.form.submitting') : t('found.form.submit')}
          onPress={submit}
          loading={submitting}
        />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardBody: { fontSize: 14, lineHeight: 20 },
});
