/* global jest */
process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

// ---------- native modules without a JS fallback in Jest ----------

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: jest.fn(() => jest.fn()), fetch: jest.fn() },
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(),
}));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  clearLastNotificationResponseAsync: jest.fn(async () => {}),
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
}));

jest.mock('expo-device', () => ({ isDevice: true }));

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => require('crypto').randomUUID()) }));

jest.mock('react-native-maps', () => {
  const { View } = require('react-native');
  const MapView = (props) => require('react').createElement(View, props);
  const Marker = (props) => require('react').createElement(View, props);
  const Polyline = (props) => require('react').createElement(View, props);
  const Circle = (props) => require('react').createElement(View, props);
  return { __esModule: true, default: MapView, Marker, Polyline, Circle };
});

// The system date/time dialog: a View carrying the picker's props (`value`, `minimumDate`,
// `onChange`…) so tests can read them and call `onChange` like the dialog would.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  const DateTimePicker = (props) =>
    require('react').createElement(View, { testID: 'native-date-picker', ...props });
  return { __esModule: true, default: DateTimePicker };
});
