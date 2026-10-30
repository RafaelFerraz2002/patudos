import { localTodayIso } from '@patudos/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { emptyHealthForm, prefillFromEntry } from '@/features/health/form-mapping';
import { HealthEntryForm } from '@/features/health/HealthEntryForm';
import { useHealthEntry } from '@/features/health/queries';

/**
 * New health booklet entry. With `?from=<entryId>` ("Registar como feito") the form starts as
 * the next one of that entry's series; if that entry cannot be read, it starts empty.
 */
export default function NewHealthEntryScreen() {
  const { t } = useTranslation();
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const source = useHealthEntry(id, from);
  const today = localTodayIso(new Date());

  return (
    <>
      <Stack.Screen options={{ title: t('health.form.newTitle') }} />
      {from && source.isPending ? (
        <Screen>
          <StateView kind="loading" title={t('common.loading')} />
        </Screen>
      ) : (
        <HealthEntryForm
          animalId={id}
          initial={source.data ? prefillFromEntry(source.data, today) : emptyHealthForm(today)}
        />
      )}
    </>
  );
}
