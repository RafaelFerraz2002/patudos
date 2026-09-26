import { Stack } from 'expo-router';
import { useTheme } from '@/theme';

/** Alert screens (new, detail, sighting, matches); also the target of alert notifications. */
export default function AlertsLayout() {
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
