import { type Href, type useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Only in-app paths are honoured as a post-auth target (never another scheme or host). */
export function safeRedirect(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) return null;
  return value;
}

/**
 * After a successful sign-in/register: leave the auth stack and land on the profile tab, or go
 * back to `redirectTo` (the screen that sent the user to log in, e.g. `/q/<token>`).
 */
export function goToProfile(router: Router, redirectTo?: string | null) {
  const target = safeRedirect(redirectTo);
  if (target) {
    // Pops back to the screen underneath the auth stack (or replaces when it isn't there).
    router.dismissTo(target as Href);
    return;
  }
  if (router.canDismiss()) router.dismissAll();
  router.replace('/(tabs)/profile');
}

/** Back to the first screen of the auth stack (login), or to it directly when deep-linked. */
export function goToLogin(router: Router) {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/(auth)/login');
}
