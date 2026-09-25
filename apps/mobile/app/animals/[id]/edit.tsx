import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Animal } from '@/api/animals';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { AnimalForm, type AnimalFormSubmit } from '@/features/animals/AnimalForm';
import { describeSaveError, type DescribedError } from '@/features/animals/api-errors';
import { animalToForm } from '@/features/animals/form-mapping';
import { useAnimal, useUpdateAnimal } from '@/features/animals/queries';

export default function EditAnimalScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const animal = useAnimal(id);

  return (
    <>
      <Stack.Screen options={{ title: t('animals.form.editTitle') }} />
      <Screen>
        {animal.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : animal.isError ? (
          <StateView
            kind="error"
            title={t('animals.form.loadErrorTitle')}
            actionLabel={t('common.retry')}
            onAction={() => void animal.refetch()}
          />
        ) : !animal.data.qrToken ? (
          // Only the owner receives the private fields; anyone else cannot edit.
          <StateView kind="error" title={t('errors.FORBIDDEN')} icon="lock-closed-outline" />
        ) : (
          <EditForm animal={animal.data} />
        )}
      </Screen>
    </>
  );
}

function EditForm({ animal }: { animal: Animal }) {
  const { t } = useTranslation();
  const router = useRouter();
  const update = useUpdateAnimal();
  const [error, setError] = useState<DescribedError>({ fieldErrors: {}, message: null });
  // Captured once so edits are not reset by background refetches.
  const [initial] = useState(() => animalToForm(animal));
  const originalPhotoIds = animal.photos.map((p) => p.id).join(',');

  const onSubmit = ({ body, photoIds }: AnimalFormSubmit) => {
    setError({ fieldErrors: {}, message: null });
    const { photoIds: _omit, ...fields } = body;
    const photosChanged = photoIds.join(',') !== originalPhotoIds;
    update.mutate(
      { id: animal.id, body: fields, photoIds: photosChanged ? photoIds : undefined },
      {
        onSuccess: () => {
          // The detail screen sits beneath us in the normal flow; deep links land there directly.
          if (router.canGoBack()) router.back();
          else router.replace(`/animals/${animal.id}`);
        },
        onError: (err) => setError(describeSaveError(err, t)),
      },
    );
  };

  return (
    <AnimalForm
      mode="edit"
      initial={initial}
      submitting={update.isPending}
      apiFieldErrors={error.fieldErrors}
      apiError={error.message}
      onSubmit={onSubmit}
    />
  );
}
