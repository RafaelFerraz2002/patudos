import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { useAlert } from '@/features/alerts/queries';
import { SightingForm } from '@/features/alerts/SightingForm';

export default function NewSightingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const status = useSession((s) => s.status);
  const alert = useAlert(id);
  // The outbox needs the user id if the sighting has to be queued offline.
  useMe();

  let body;
  if (status === 'loading' || alert.isPending) {
    body = <StateView kind="loading" title={t('common.loading')} />;
  } else if (status === 'signedOut') {
    body = (
      <StateView
        kind="empty"
        title={t('sightings.form.signIn')}
        icon="person-circle-outline"
        actionLabel={t('social.feed.signIn')}
        onAction={() => router.push('/(auth)/login')}
      />
    );
  } else if (alert.isError) {
    body = (
      <StateView
        kind="error"
        title={t('alerts.detail.loadError')}
        actionLabel={t('common.retry')}
        onAction={() => void alert.refetch()}
      />
    );
  } else if (alert.data.status !== 'ACTIVE') {
    body = (
      <StateView
        kind="empty"
        icon="checkmark-circle-outline"
        title={t('errors.ALERT_NOT_ACTIVE')}
      />
    );
  } else {
    return (
      <>
        <Stack.Screen options={{ title: t('sightings.form.title') }} />
        <SightingForm
          alertId={alert.data.id}
          near={alert.data.lastSeenLocation ?? undefined}
          lastSeenAt={alert.data.lastSeenAt}
        />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('sightings.form.title') }} />
      <Screen>{body}</Screen>
    </>
  );
}
