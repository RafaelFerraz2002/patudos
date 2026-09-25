import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { AnimalForm, type AnimalFormSubmit } from '@/features/animals/AnimalForm';
import { describeSaveError, type DescribedError } from '@/features/animals/api-errors';
import { useCreateAnimal } from '@/features/animals/queries';

export default function NewAnimalScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateAnimal();
  const [error, setError] = useState<DescribedError>({ fieldErrors: {}, message: null });

  const onSubmit = ({ body }: AnimalFormSubmit) => {
    setError({ fieldErrors: {}, message: null });
    create.mutate(body, {
      onSuccess: (animal) => router.replace(`/animals/${animal.id}`),
      onError: (err) => setError(describeSaveError(err, t)),
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: t('animals.form.newTitle') }} />
      <Screen>
        <AnimalForm
          mode="create"
          submitting={create.isPending}
          apiFieldErrors={error.fieldErrors}
          apiError={error.message}
          onSubmit={onSubmit}
        />
      </Screen>
    </>
  );
}
