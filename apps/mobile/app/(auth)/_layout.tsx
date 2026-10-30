import { Stack } from 'expo-router';
import { useStackScreenOptions } from '@/navigation/stack-options';

/** Auth flow (login → register / forgot → reset). Presented over the tabs without the root header. */
export default function AuthLayout() {
  const screenOptions = useStackScreenOptions();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Stack screenOptions={screenOptions} />
    </>
  );
}
