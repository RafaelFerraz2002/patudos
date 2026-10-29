import { type LatLng, SIGHTING_BEFORE_LOSS_TOLERANCE_MS, SIGHTING_NOTE_MAX } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { PhotoGrid } from '@/components/ui/PhotoGrid';
import { Section } from '@/components/ui/Section';
import { TextArea } from '@/components/ui/TextArea';
import { usePhotoUploads } from '@/features/animals/use-photo-uploads';
import { LocationCard } from '@/features/feed/LocationCard';
import { radius, spacing, useTheme } from '@/theme';
import { describeSightingError } from './api-errors';
import { DateTimeField } from './DateTimeField';
import {
  type FieldMessage,
  presetToIso,
  type SightingField,
  type SightingFieldErrors,
  validateSightingForm,
} from './form-mapping';
import { LocationPicker } from './LocationPicker';
import { useAddSighting } from './queries';
import { usePinLocation } from './use-pin-location';

interface Props {
  alertId: string;
  /** The alert's last-seen point: where the map opens while the position is unknown. */
  near?: LatLng;
  /** The alert's `lastSeenAt`: sightings more than 7 days before it are refused (API rule). */
  lastSeenAt?: string;
}

/** "Vi este animal": where, when, a note and one optional photo. Queued when offline. */
export function SightingForm({ alertId, near, lastSeenAt }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const add = useAddSighting(alertId);
  const pin = usePinLocation();
  const uploads = usePhotoUploads([], 1);

  const [seenAt, setSeenAt] = useState(() => presetToIso('now', new Date()));
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<SightingFieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const minimumDate = lastSeenAt
    ? new Date(Date.parse(lastSeenAt) - SIGHTING_BEFORE_LOSS_TOLERANCE_MS)
    : undefined;

  const message = (m: FieldMessage | undefined) => (m ? t(m.key, m.params) : undefined);
  const clearError = (field: SightingField) =>
    setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  const submit = () => {
    setApiError(null);
    const photo = uploads.entries[0];
    const result = validateSightingForm(
      { seenAt, location: pin.pin, note, photoId: photo?.photo?.id ?? null },
      new Date(),
      lastSeenAt ?? null,
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    add.mutate(
      // A photo that could not be uploaded yet (offline) still travels with a queued sighting.
      { body: result.body, localPhotoUri: photo?.localUri ?? null },
      {
        onSuccess: (outcome) => {
          if (outcome.queued) setQueued(true);
          else router.back();
        },
        onError: (err) => {
          const described = describeSightingError(err, t);
          setErrors(described.fieldErrors);
          setApiError(described.message);
        },
      },
    );
  };

  const submitting = add.isPending;
  const locked = submitting || queued;

  return (
    <FormScreen>
      <DateTimeField
        label={t('sightings.form.seenAt')}
        value={seenAt}
        onChange={(iso) => {
          clearError('seenAt');
          setSeenAt(iso);
        }}
        minimumDate={minimumDate}
        error={message(errors.seenAt)}
        disabled={locked}
      />

      <Section title={t('sightings.form.where')}>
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
          initialRegion={near}
          hint={t('alerts.form.pinHint')}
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

      <TextArea
        testID="sighting-note"
        label={t('sightings.form.note')}
        value={note}
        onChangeText={(text) => {
          clearError('note');
          setNote(text);
        }}
        placeholder={t('sightings.form.notePlaceholder')}
        maxLength={SIGHTING_NOTE_MAX}
        counter={t('social.composer.counter', { count: note.length, max: SIGHTING_NOTE_MAX })}
        error={message(errors.note)}
        editable={!locked}
        minLines={3}
      />

      <Section title={t('sightings.form.photo')}>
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
          max={1}
          onAdd={() => void uploads.add()}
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

      {apiError ? <Notice kind="error" text={apiError} /> : null}

      {queued ? (
        <>
          <Notice kind="info" text={t('sightings.form.queued')} />
          <Button label={t('common.back')} onPress={() => router.back()} />
        </>
      ) : (
        <Button
          testID="sighting-submit"
          label={submitting ? t('sightings.form.submitting') : t('sightings.form.submit')}
          onPress={submit}
          loading={submitting}
          disabled={uploads.uploading}
        />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardBody: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
