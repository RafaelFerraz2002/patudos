import * as Sentry from '@sentry/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { InteractionManager, useColorScheme } from 'react-native';
import 'react-native-reanimated';
import { installAppStateFocus } from '@/api/focus-manager';
import { createQueryClient } from '@/api/query-client';
import { clearCacheOnSignOut } from '@/api/session-cache';
import { useSession } from '@/auth/session-store';
import { i18n, initI18n } from '@/i18n';
import { setStoredLocale } from '@/i18n/locale-storage';
import { scrubBreadcrumb } from '@/lib/sentry-scrub';
import { useStackScreenOptions } from '@/navigation/stack-options';
import { PushBootstrap } from '@/notifications/PushBootstrap';
import { PushPromptHost } from '@/notifications/PushPromptHost';
import { OutboxBootstrap } from '@/offline/OutboxBootstrap';
import { useTheme } from '@/theme';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = { initialRouteName: '(tabs)' };

// Error reporting, only when a DSN is configured (EXPO_PUBLIC_SENTRY_DSN, inlined by Metro).
// Needs a dev/production build made after @sentry/react-native was added (native module).
const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: __DEV__ ? 'development' : 'production',
    // Errors only: no performance tracing, no user data (RGPD).
    tracesSampleRate: 0,
    sendDefaultPii: false,
    // Only navigation and HTTP breadcrumbs, without query strings: no location, no screen text.
    beforeBreadcrumb: scrubBreadcrumb,
  });
}

initI18n();
// Pauses polling (chat) while the app is in the background; refetches when it comes back.
installAppStateFocus();

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  // Every sign-out (manual, account deletion, refresh rejected) empties the cache.
  useEffect(() => clearCacheOnSignOut(queryClient), [queryClient]);
  const hydrate = useSession((s) => s.hydrate);
  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // The signed-in user's saved language wins over the device language.
  const userLocale = useSession((s) => s.user?.locale);
  useEffect(() => {
    if (!userLocale) return;
    void setStoredLocale(userLocale);
    if (i18n.language === userLocale) return;
    // Defer so the global re-render never lands in the middle of a navigator mount.
    const task = InteractionManager.runAfterInteractions(
      () => void i18n.changeLanguage(userLocale),
    );
    return () => task.cancel();
  }, [userLocale]);
  const scheme = useColorScheme();
  const { colors } = useTheme();
  const stackOptions = useStackScreenOptions();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <QueryClientProvider client={queryClient}>
      <OutboxBootstrap />
      <PushBootstrap />
      <ThemeProvider value={navTheme}>
        <StatusBar style="auto" />
        <Stack screenOptions={stackOptions}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
        <PushPromptHost />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
