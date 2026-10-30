import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { OrganizationForm } from '@/features/organizations/OrganizationForm';
import { useMyOrganization } from '@/features/organizations/queries';

/** Request an organization account, or edit / resubmit mine. */
export default function EditOrganizationScreen() {
  const { t } = useTranslation();
  const mine = useMyOrganization();
  const title = mine.data ? t('org.form.titleEdit') : t('org.form.titleNew');

  return (
    <>
      <Stack.Screen options={{ title }} />
      {mine.isSuccess ? (
        <OrganizationForm key={mine.data?.id ?? 'new'} org={mine.data} />
      ) : (
        <Screen>
          {mine.isError ? (
            <StateView
              kind="error"
              title={t('org.statusScreen.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void mine.refetch()}
            />
          ) : (
            <StateView kind="loading" title={t('common.loading')} />
          )}
        </Screen>
      )}
    </>
  );
}
