import { existsSync } from 'node:fs';
import { type ConfigContext, type ExpoConfig } from 'expo/config';

// Secrets come from the environment (see .env.example); nothing here is committed.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';
const easProjectId = process.env.EXPO_PROJECT_ID;
// Without any key in the manifest the Maps SDK throws on every MapView ("API key not found"); a
// placeholder keeps the app usable with blank map tiles (emulator, CI, builds without secrets).
const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY || 'missing-google-maps-key';
if (!process.env.GOOGLE_MAPS_ANDROID_API_KEY) {
  console.warn('GOOGLE_MAPS_ANDROID_API_KEY not set — map tiles will be blank');
}
// Host of the public web (e.g. patudos.pt). When set, Android opens https://<host>/q/<token>
// (the collar QR) in the app as a verified App Link; unset = no intent filter at all.
const webHost = process.env.WEB_HOST?.trim();
const qrAppLinks = webHost
  ? [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: webHost, pathPrefix: '/q/' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ]
  : [];

// Origin of the public web (EXPO_PUBLIC_WEB_URL, e.g. https://patudos.pt): the app links to the
// privacy policy and terms there (src/lib/legal-links.ts; hidden when unset). Read at runtime by
// Metro, but a store build without it would ship without a privacy policy link (decision 187).
const webUrl = process.env.EXPO_PUBLIC_WEB_URL?.trim();
if (!webUrl || !/^https?:\/\/[^/\s]/i.test(webUrl)) {
  if (process.env.EAS_BUILD_PROFILE === 'production') {
    throw new Error(
      'EXPO_PUBLIC_WEB_URL must be set to the public web origin (e.g. https://patudos.pt) for a ' +
        'production build: the app links to the privacy policy and terms there.',
    );
  }
  console.warn('EXPO_PUBLIC_WEB_URL not set — the privacy policy and terms links are hidden');
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Patudos',
  slug: 'patudos',
  scheme: 'patudos',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'pt.patudos.app',
    infoPlist: { CFBundleAllowMixedLocalizations: true },
  },
  android: {
    package: 'pt.patudos.app',
    adaptiveIcon: {
      backgroundColor: '#FFF7ED',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    ...(qrAppLinks.length > 0 ? { intentFilters: qrAppLinks } : {}),
    config: { googleMaps: { apiKey: mapsKey } },
    ...(existsSync(googleServicesFile) ? { googleServicesFile } : {}),
  },
  web: { bundler: 'metro', output: 'static', favicon: './assets/images/favicon.png' },
  locales: {},
  plugins: [
    'expo-router',
    'expo-localization',
    'expo-secure-store',
    ['expo-notifications', { icon: './assets/images/icon.png', color: '#C2410C' }],
    '@react-native-community/datetimepicker',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'A localização é usada para mostrar publicações e alertas perto de ti e para marcar onde um animal foi visto.',
      },
    ],
    // Error reporting (off unless EXPO_PUBLIC_SENTRY_DSN is set; see app/_layout.tsx). Source maps
    // are uploaded on release builds with SENTRY_AUTH_TOKEN in the build environment (never here);
    // without it set SENTRY_DISABLE_AUTO_UPLOAD=true (eas.json does for preview/production).
    [
      '@sentry/react-native/expo',
      {
        url: 'https://sentry.io/',
        organization: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        resizeMode: 'contain',
        backgroundColor: '#FFF7ED',
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: easProjectId ? { eas: { projectId: easProjectId } } : undefined,
});
