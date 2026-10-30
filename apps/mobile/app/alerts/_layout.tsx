import { Stack } from 'expo-router';
import { useStackScreenOptions } from '@/navigation/stack-options';

/** Alert screens (new, detail, sighting, matches); also the target of alert notifications. */
export default function AlertsLayout() {
  const screenOptions = useStackScreenOptions();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Stack screenOptions={screenOptions} />
    </>
  );
}
