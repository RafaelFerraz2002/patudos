import { Stack } from 'expo-router';
import { useTheme } from '@/theme';

/** Found-report screens (new, detail, matches); also the target of FOUND_NEARBY notifications. */
export default function FoundLayout() {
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
