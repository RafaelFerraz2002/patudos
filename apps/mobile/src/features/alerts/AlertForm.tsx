import { ALERT_DESCRIPTION_MAX } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { type Animal } from '@/api/animals';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { Section } from '@/components/ui/Section';
import { TextArea } from '@/components/ui/TextArea';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { LocationCard } from '@/features/feed/LocationCard';
import { askForPushAt } from '@/notifications/push-prompt';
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
import { useCreateAlert, useMyAlerts } from './queries';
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
  const { colors } = useTheme();
  const router = useRouter();
  const create = useCreateAlert();
  const pin = usePinLocation();
  // An animal can only have one ACTIVE alert: say so on its chip instead of failing at the end.
  const myActive = useMyAlerts('ACTIVE');
  const activeAlertOf = new Map((myActive.data ?? []).map((a) => [a.animal.id, a.id]));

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

  const selectAnimal = (animal: Animal | null) => {
    clearError('animalId');
    setAnimalId(animal?.id ?? null);
    // Prefill with the new animal's marks unless the owner already wrote something.
    if (!descriptionTouched) setDescription(animal?.distinctiveMarks ?? '');
  };

  // Once the active alerts are known (and whenever they change): drop a selection that already
  // has one, and pick the only eligible animal when there is exactly one (DES-10) — but never in
  // place of an animal the owner asked for (?animalId): that would put the alert on a pet that is
  // at home; the "Já tem alerta ativo · Abrir" link explains the requested one instead. Adjusted
  // during render (React's "state from previous render" pattern), not in an effect.
  const activeKey = myActive.isSuccess ? [...activeAlertOf.keys()].sort().join(',') : null;
  const [syncedKey, setSyncedKey] = useState<string | null>(null);
  if (activeKey !== null && activeKey !== syncedKey) {
    setSyncedKey(activeKey);
    if (!animalId || activeAlertOf.has(animalId)) {
      const eligible = animals.filter((a) => !activeAlertOf.has(a.id));
      const autoPick = !initialAnimal && eligible.length === 1 ? eligible[0] : undefined;
      selectAnimal(autoPick ?? null);
    }
  }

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
      onSuccess: async (outcome) => {
        // Sightings and "Está comigo" only reach the owner in time as pushes (PROD-01).
        if (outcome.queued) {
          void askForPushAt('alertCreated');
          setQueued(true);
          return;
        }
        // Queued before opening the alert, so its banner never shows under the sheet (it
        // waits for the answer, and a "no" there closes it too).
        await askForPushAt('alertCreated', { alertId: outcome.result.id });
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
          {animals.map((animal, index) => (
            <Chip
              key={animal.id}
              testID={`alert-animal-${index}`}
              label={animal.name}
              selected={animal.id === animalId}
              onPress={() => selectAnimal(animal)}
              disabled={locked || activeAlertOf.has(animal.id)}
            />
          ))}
        </View>
        {animals
          .filter((animal) => activeAlertOf.has(animal.id))
          .map((animal) => (
            <View key={animal.id} style={styles.activeRow}>
              <Text style={[styles.activeName, { color: colors.muted }]}>{animal.name}</Text>
              <TextLink
                label={t('alerts.form.alreadyActive')}
                onPress={() =>
                  router.push({
                    pathname: '/alerts/[id]',
                    params: { id: activeAlertOf.get(animal.id) ?? '' },
                  })
                }
              />
            </View>
          ))}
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
          testID="alert-submit"
          label={submitting ? t('alerts.form.submitting') : t('alerts.form.submit')}
          onPress={submit}
          loading={submitting}
        />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  activeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  activeName: { fontSize: 15, fontWeight: '600' },
});
