import { ALERT_DESCRIPTION_MAX } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { type Animal } from '@/api/animals';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextArea } from '@/components/ui/TextArea';
import { TextField } from '@/components/ui/TextField';
import { LocationCard } from '@/features/feed/LocationCard';
import { spacing, useTheme } from '@/theme';
import { describeAlertError } from './api-errors';
import { DateTimeField } from './DateTimeField';
import {
  type AlertField,
  type AlertFieldErrors,
  type FieldMessage,
  presetToIso,
  validateAlertForm,
} from './form-mapping';
import { LocationPicker } from './LocationPicker';
import { useCreateAlert } from './queries';
import { usePinLocation } from './use-pin-location';

interface Props {
  animals: Animal[];
  /** `?animalId=` from the route (animal profile → "Desapareceu?"). */
  initialAnimalId?: string;
}

function pickInitialAnimal(animals: Animal[], requested?: string): Animal | null {
  const match = requested ? animals.find((a) => a.id === requested) : undefined;
  if (match) return match;
  return animals.length === 1 ? (animals[0] ?? null) : null;
}

/**
 * The "≤ 30 s" missing-pet form: everything is prefilled (animal, now, current position,
 * distinctive marks) so the owner can publish with a single tap in the common case.
 */
export function AlertForm({ animals, initialAnimalId }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateAlert();
  const pin = usePinLocation();

  const initialAnimal = pickInitialAnimal(animals, initialAnimalId);
  const [animalId, setAnimalId] = useState<string | null>(initialAnimal?.id ?? null);
  const [lastSeenAt, setLastSeenAt] = useState(() => presetToIso('now', new Date()));
  const [description, setDescription] = useState(initialAnimal?.distinctiveMarks ?? '');
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const [reward, setReward] = useState('');
  const [errors, setErrors] = useState<AlertFieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  const message = (m: FieldMessage | undefined) => (m ? t(m.key, m.params) : undefined);
  const clearError = (field: AlertField) =>
    setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  const selectAnimal = (animal: Animal) => {
    clearError('animalId');
    setAnimalId(animal.id);
    // Prefill with the new animal's marks unless the owner already wrote something.
    if (!descriptionTouched) setDescription(animal.distinctiveMarks ?? '');
  };

  const submit = () => {
    setApiError(null);
    const result = validateAlertForm({
      animalId,
      lastSeenAt,
      location: pin.pin,
      description,
      reward,
    });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(result.body, {
      onSuccess: (outcome) => {
        if (outcome.queued) {
          setQueued(true);
          return;
        }
        router.replace({ pathname: '/alerts/[id]', params: { id: outcome.result.id } });
      },
      onError: (err) => {
        const described = describeAlertError(err, t);
        setErrors(described.fieldErrors);
        setApiError(described.message);
      },
    });
  };

  const submitting = create.isPending;
  const locked = submitting || queued;

  return (
    <FormScreen>
      <Section
        title={t('alerts.form.animal')}
        hint={t('alerts.form.pickAnimal')}
        error={message(errors.animalId)}
      >
        <View style={styles.chips} accessibilityRole="radiogroup">
          {animals.map((animal) => (
            <Chip
              key={animal.id}
              label={animal.name}
              selected={animal.id === animalId}
              onPress={() => selectAnimal(animal)}
              disabled={locked}
            />
          ))}
        </View>
      </Section>

      <DateTimeField
        label={t('alerts.form.lastSeenAt')}
        value={lastSeenAt}
        onChange={(iso) => {
          clearError('lastSeenAt');
          setLastSeenAt(iso);
        }}
        error={message(errors.lastSeenAt)}
        disabled={locked}
      />

      <Section title={t('alerts.form.lastSeenWhere')}>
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
            clearError('lastSeenLocation');
            pin.onChange(value);
          }}
          hint={t('alerts.form.pinHint')}
          warning={t('alerts.form.homeWarning')}
          error={message(errors.lastSeenLocation)}
          useMyLocationLabel={t('common.useMyLocation')}
          onUseMyLocation={() => {
            clearError('lastSeenLocation');
            pin.locateMe();
          }}
          locating={pin.locating}
          disabled={locked}
        />
      </Section>

      <TextArea
        label={t('alerts.form.description')}
        value={description}
        onChangeText={(text) => {
          clearError('description');
          setDescriptionTouched(true);
          setDescription(text);
        }}
        placeholder={t('alerts.form.descriptionPlaceholder')}
        maxLength={ALERT_DESCRIPTION_MAX}
        counter={t('social.composer.counter', {
          count: description.length,
          max: ALERT_DESCRIPTION_MAX,
        })}
        error={message(errors.description)}
        editable={!locked}
        minLines={3}
      />

      <TextField
        label={t('alerts.form.reward')}
        value={reward}
        onChangeText={(text) => {
          clearError('rewardCents');
          setReward(text);
        }}
        placeholder={t('alerts.form.rewardPlaceholder')}
        keyboardType="decimal-pad"
        error={message(errors.rewardCents)}
        editable={!locked}
      />

      {apiError ? <Notice kind="error" text={apiError} /> : null}

      {queued ? (
        <>
          <Notice kind="info" text={t('alerts.form.queued')} />
          <Button label={t('common.back')} onPress={() => router.back()} />
        </>
      ) : (
        <Button
          label={submitting ? t('alerts.form.submitting') : t('alerts.form.submit')}
          onPress={submit}
          loading={submitting}
        />
      )}
    </FormScreen>
  );
}

export function Section({
  title,
  hint,
  error,
  children,
}: {
  title: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
