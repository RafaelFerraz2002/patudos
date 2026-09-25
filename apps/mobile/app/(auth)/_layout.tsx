import { Stack } from 'expo-router';
import { useTheme } from '@/theme';

/** Auth flow (login → register / forgot → reset). Presented over the tabs without the root header. */
export default function AuthLayout() {
  const { colors } = useTheme();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700' },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  );
}
