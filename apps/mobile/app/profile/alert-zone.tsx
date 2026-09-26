import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { AlertZoneScreen } from '@/features/zone/AlertZoneScreen';

export default function AlertZoneRoute() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('zone.title') }} />
      <Screen>
        <AlertZoneScreen />
      </Screen>
    </>
  );
}
