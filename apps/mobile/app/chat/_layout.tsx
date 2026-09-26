import { Stack } from 'expo-router';
import { useTheme } from '@/theme';

/** Chat screens (list, conversation); also the target of MESSAGE notifications. */
export default function ChatLayout() {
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
