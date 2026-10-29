import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { AlertForm } from '@/features/alerts/AlertForm';
import { useMyAnimals } from '@/features/animals/queries';

export default function NewAlertScreen() {
  const { t } = useTranslation();
  const status = useSession((s) => s.status);
  return (
    <>
      <Stack.Screen options={{ title: t('alerts.form.title') }} />
      {status === 'loading' ? (
        <Screen>
          <StateView kind="loading" title={t('common.loading')} />
        </Screen>
      ) : status === 'signedOut' ? (
        <SignedOut />
      ) : (
        <AlertGate />
      )}
    </>
  );
}

function SignedOut() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen>
      <StateView
        kind="empty"
        title={t('lostFound.signInToCreate')}
        icon="person-circle-outline"
        actionLabel={t('social.feed.signIn')}
        onAction={() => router.push('/(auth)/login')}
      />
    </Screen>
  );
}

/** An alert is always about one of my animals: none yet → create one first. */
function AlertGate() {
  const { t } = useTranslation();
  const router = useRouter();
  const { animalId } = useLocalSearchParams<{ animalId?: string }>();
  const animals = useMyAnimals();
  // The outbox needs the user id if the alert has to be queued offline.
  useMe();

  // Back from creating the first animal (`/animals/new?from=alert`): the list is still being
  // refetched, so wait for it instead of flashing the "no animals" state.
  const awaitingNewAnimal =
    !!animalId && animals.isFetching && !animals.data?.some((a) => a.id === animalId);
  if (animals.isPending || awaitingNewAnimal) {
    return (
      <Screen>
        <StateView kind="loading" title={t('common.loading')} />
      </Screen>
    );
  }
  if (animals.isError) {
    return (
      <Screen>
        <StateView
          kind="error"
          title={t('social.composer.animalsLoadError')}
          actionLabel={t('common.retry')}
          onAction={() => void animals.refetch()}
        />
      </Screen>
    );
  }
  if (animals.data.length === 0) {
    return (
      <Screen>
        <StateView
          kind="empty"
          title={t('alerts.form.noAnimalsTitle')}
          body={t('alerts.form.noAnimalsBody')}
          icon="paw-outline"
          actionLabel={t('social.composer.addAnimal')}
          onAction={() => router.push('/animals/new?from=alert')}
        />
      </Screen>
    );
  }
  return <AlertForm animals={animals.data} initialAnimalId={animalId} />;
}
