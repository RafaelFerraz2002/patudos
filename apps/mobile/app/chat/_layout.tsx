import { Stack } from 'expo-router';
import { useStackScreenOptions } from '@/navigation/stack-options';

/** Chat screens (list, conversation); also the target of MESSAGE notifications. */
export default function ChatLayout() {
  const screenOptions = useStackScreenOptions();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Stack screenOptions={screenOptions} />
    </>
  );
}
