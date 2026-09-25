import { type common as ptCommon } from '../pt-PT/common.js';
import { type DeepStringify } from '../types.js';

export const common: DeepStringify<typeof ptCommon> = {
  app: { name: 'Patudos' },
  tabs: {
    feed: 'Home',
    map: 'Map',
    lostFound: 'Lost & Found',
    lostFoundTab: 'Lost & Found',
    profile: 'Profile',
  },
  common: { retry: 'Try again', loading: 'Loading…', back: 'Back', cancel: 'Cancel', save: 'Save' },
  feed: { emptyTitle: 'No posts yet', emptyBody: 'Follow animals to see their posts here.' },
  map: {
    emptyTitle: 'Map coming soon',
    emptyBody: 'Lost alerts, found animals and sightings will show up here.',
  },
  lostFound: {
    title: 'Lost & Found',
    lostCta: 'My pet is missing',
    foundCta: 'I found an animal',
    emptyTitle: 'No alerts nearby',
    emptyBody: 'When someone reports a missing animal in your area, it shows up here.',
  },
  profile: { emptyTitle: 'No account yet', emptyBody: 'Create an account to add your pets.' },
  status: {
    apiOk: 'Connected to server',
    apiDown: 'Cannot reach server',
    checking: 'Checking connection…',
  },
  errors: {
    VALIDATION_ERROR: 'Some fields are not valid.',
    UNAUTHORIZED: 'You need to sign in.',
    FORBIDDEN: "You don't have permission to do that.",
    NOT_FOUND: "We couldn't find what you were looking for.",
    RATE_LIMITED: 'Too many requests. Try again in a moment.',
    INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
    NETWORK_ERROR: 'No internet connection.',
    notFoundScreen: "This screen doesn't exist.",
    goHome: 'Go home',
  },
};
