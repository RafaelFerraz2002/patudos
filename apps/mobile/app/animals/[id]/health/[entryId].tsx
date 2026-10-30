import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { isEntryGone } from '@/features/health/api-errors';
import { entryToForm } from '@/features/health/form-mapping';
import { HealthEntryForm } from '@/features/health/HealthEntryForm';
import { useHealthEntry } from '@/features/health/queries';
import { formatWeight } from '@/lib/format';

/** Edit (or delete) one health booklet entry. */
export default function EditHealthEntryScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { id, entryId } = useLocalSearchParams<{ id: string; entryId: string }>();
  const entry = useHealthEntry(id, entryId);
  // The weight is shown back with the separator people type here ("12,4" in pt-PT).
  const decimalSeparator = formatWeight(1.5, i18n.language).replace(/\d/g, '') || ',';

  return (
    <>
      <Stack.Screen options={{ title: t('health.form.editTitle') }} />
      {entry.data ? (
        <HealthEntryForm
          animalId={id}
          entry={entry.data}
          initial={entryToForm(entry.data, decimalSeparator)}
        />
      ) : (
        <Screen>
          {entry.isError && isEntryGone(entry.error) ? (
            // Deleted on another phone (or the animal is gone).
            <StateView
              kind="empty"
              icon="document-outline"
              title={t('health.notFound')}
              actionLabel={t('common.back')}
              onAction={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace({ pathname: '/animals/[id]', params: { id, tab: 'health' } })
              }
            />
          ) : entry.isError ? (
            <StateView
              kind="error"
              title={t('health.list.loadError')}
              actionLabel={t('health.list.retry')}
              onAction={() => void entry.refetch()}
            />
          ) : (
            <StateView kind="loading" title={t('common.loading')} />
          )}
        </Screen>
      )}
    </>
  );
}
