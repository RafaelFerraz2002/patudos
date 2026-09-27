import {
  type notifications as ptNotifications,
  type zone as ptZone,
} from '../pt-PT/notifications.js';
import { type DeepStringify } from '../types.js';

export const notifications: DeepStringify<typeof ptNotifications> = {
  title: 'Notifications',
  empty: 'No notifications',
  emptyBody: "We'll tell you here about nearby alerts, sightings, matches and messages.",
  markAllRead: 'Mark all as read',
  unread_one: '{{count}} unread',
  unread_other: '{{count}} unread',
  loadError: 'Could not load your notifications.',
  signIn: 'Sign in to see your notifications.',
  row: '{{text}}, {{time}}',
  rowUnread: 'Unread: {{text}}, {{time}}',
  bell: 'Notifications',
  bellUnread_one: 'Notifications, {{count}} unread',
  bellUnread_other: 'Notifications, {{count}} unread',
  badgeMax: '99+',
  types: {
    ALERT_NEARBY: '{{animalName}} went missing {{distanceKm}} km from you',
    FOUND_NEARBY: 'A {{species}} was found {{distanceKm}} km from you',
    SIGHTING: 'Someone saw {{animalName}}',
    HAVE_IT: 'Someone says they have {{animalName}}',
    MATCH: 'Possible match for {{animalName}} ({{score}}%)',
    MESSAGE: '{{fromName}}: {{preview}}',
    QR_SCAN: "Someone scanned {{animalName}}'s QR",
  },
  pushTitle: {
    ALERT_NEARBY: 'Missing pet near you',
    FOUND_NEARBY: 'Animal found near you',
    SIGHTING: 'New sighting',
    HAVE_IT: 'Someone has your pet',
    MATCH: 'Possible match',
    MESSAGE: 'New message',
    QR_SCAN: 'Someone found your pet',
  },
};

export const zone: DeepStringify<typeof ptZone> = {
  title: 'Alert zone',
  body: 'Get notified when an animal goes missing or is found near you.',
  enable: 'Turn on alerts',
  disable: 'Turn off alerts',
  radius: 'Radius',
  radiusValue: '{{km}} km',
  locate: 'Use my location',
  save: 'Save zone',
  saved: 'Zone saved.',
  pushExplain:
    'To notify you even when the app is closed, Patudos needs permission to send notifications.',
  pushAllow: 'Allow notifications',
  pushDenied: "Without notifications, you'll only see alerts when you open the app.",
  pushBlocked: 'Notifications are turned off. You can turn them on in your phone settings.',
  openSettings: 'Open settings',
  notSet: "You haven't set your zone yet.",
  setHint: 'Pick a spot near home and the radius you want to be notified about.',
  privacyNote: 'We store a point shifted by ~200 m, never your exact address.',
  savedNote:
    'The pin now shows the stored point, about 200 m from the one you chose, to protect your address.',
  saveError: 'Could not save your zone. Please try again.',
  loadError: 'Could not load your zone.',
  signIn: 'Sign in to choose your alert zone.',
  mapLabel: 'Alert zone map',
  markerLabel: 'Centre of the alert zone',
  pinHint: 'Drag the pin or tap the map to move the centre of the zone.',
  locationBody:
    'We only use your location to put the centre of the zone where you are now. You can always adjust it on the map.',
  radiusLabel: 'Radius: {{km}} km',
  push: 'Notifications',
  pushGranted: 'Notifications are on for this phone.',
};
