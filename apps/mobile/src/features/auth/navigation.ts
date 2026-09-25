import { type useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** After a successful sign-in/register: leave the auth stack and land on the profile tab. */
export function goToProfile(router: Router) {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/(tabs)/profile');
}

/** Back to the first screen of the auth stack (login), or to it directly when deep-linked. */
export function goToLogin(router: Router) {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/(auth)/login');
}
