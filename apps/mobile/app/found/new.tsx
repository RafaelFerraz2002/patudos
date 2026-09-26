import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { FoundForm } from '@/features/found/FoundForm';

export default function NewFoundReportScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const status = useSession((s) => s.status);
  // Refreshes the stored profile; the outbox needs the user id if the report is queued.
  useMe();

  return (
    <>
      <Stack.Screen options={{ title: t('found.form.title') }} />
      {status === 'loading' ? (
        <Screen>
          <StateView kind="loading" title={t('common.loading')} />
        </Screen>
      ) : status === 'signedOut' ? (
        <Screen>
          <StateView
            kind="empty"
            title={t('lostFound.signInToCreate')}
            icon="person-circle-outline"
            actionLabel={t('social.feed.signIn')}
            onAction={() => router.push('/(auth)/login')}
          />
        </Screen>
      ) : (
        <FoundForm />
      )}
    </>
  );
}
