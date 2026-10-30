import { Stack } from 'expo-router';
import { useStackScreenOptions } from '@/navigation/stack-options';

/** Found-report screens (new, detail, matches); also the target of FOUND_NEARBY notifications. */
export default function FoundLayout() {
  const screenOptions = useStackScreenOptions();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Stack screenOptions={screenOptions} />
    </>
  );
}
