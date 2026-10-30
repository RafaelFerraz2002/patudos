import { type MapItem, type PrivateUser } from '@patudos/shared';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { mapApi } from '@/api/map';
import { i18n, initI18n } from '@/i18n';
import { notificationsApi } from '@/api/notifications';
import { useSession } from '@/auth/session-store';
import { palettes } from '@/theme';
import { useMapPrefs } from './map-prefs';
import { MapTab, PORTUGAL_REGION, ZONE_WAIT_MS } from './MapTab';

const mockAnimateToRegion = jest.fn();
jest.mock('react-native-maps', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories can't use imports */
  const React = require('react') as typeof import('react');
  const { View } = require('react-native') as typeof import('react-native');
  /* eslint-enable @typescript-eslint/no-require-imports */
  // The default mock (jest.setup.js) has no ref API: this one records animateToRegion.
  const MapView = React.forwardRef(function MapView(props: object, ref) {
    React.useImperativeHandle(ref, () => ({ animateToRegion: mockAnimateToRegion }));
    return React.createElement(View, props);
  });
  const Marker = (props: object) => React.createElement(View, props);
  return { __esModule: true, default: MapView, Marker, PROVIDER_GOOGLE: 'google' };
});

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(async () => ({
    granted: false,
    status: 'undetermined',
    canAskAgain: true,
  })),
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  PermissionStatus: { UNDETERMINED: 'undetermined' },
  Accuracy: { Balanced: 3 },
}));
jest.mock('@/api/map', () => ({ mapApi: { items: jest.fn() } }));
jest.mock('@/api/notifications', () => ({ notificationsApi: { getZone: jest.fn() } }));
jest.mock('@/auth/user-storage', () => ({
  userStorage: { get: jest.fn(async () => null), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const api = mapApi as jest.Mocked<typeof mapApi>;
const location = jest.requireMock('expo-location') as {
  requestForegroundPermissionsAsync: jest.Mock;
  getForegroundPermissionsAsync: jest.Mock;
  getLastKnownPositionAsync: jest.Mock;
};

const alert: MapItem = {
  type: 'ALERT',
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  lat: 41.15,
  lng: -8.61,
  species: 'DOG',
  title: 'Bolinhas',
  thumb: null,
  at: '2026-09-26T10:00:00.000Z',
  orgKind: null,
  slug: null,
  alertId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
};

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({ status: 'signedOut', user: null, tokens: null });
  useMapPrefs.setState({ lastRegion: null, hydrated: true });
});

afterEach(() => {
  jest.useRealTimers();
});

const porto = { latitude: 41.15, longitude: -8.61, latitudeDelta: 0.05, longitudeDelta: 0.05 };

describe('MapTab', () => {
  it('asks to zoom in instead of fetching while the whole country is in view', async () => {
    await render(<MapTab />, { wrapper });
    expect(screen.getByText(i18n.t('map.zoomIn'))).toBeTruthy();
    expect(api.items).not.toHaveBeenCalled();
  });

  it('fetches the rounded bbox after the map settles and opens the selected alert', async () => {
    api.items.mockResolvedValue({ items: [alert], truncated: true });
    await render(<MapTab />, { wrapper });

    await act(async () => {
      fireEvent(screen.getByLabelText(i18n.t('map.mapLabel')), 'regionChangeComplete', porto);
    });
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    expect(api.items).toHaveBeenCalledWith({
      bbox: '-8.635,41.125,-8.584,41.175',
      species: undefined,
      types: 'ALERT,FOUND,SIGHTING,ORG',
    });
    expect(await screen.findByText(i18n.t('map.truncated'))).toBeTruthy();

    const label = i18n.t('map.markerLabel', { title: 'Bolinhas', type: i18n.t('map.typeALERT') });
    await act(async () => {
      fireEvent.press(screen.getAllByLabelText(label)[0]!);
    });
    await act(async () => {
      fireEvent.press(screen.getByText(i18n.t('map.openAlert')));
    });
    expect(mockPush).toHaveBeenCalledWith(`/alerts/${alert.id}`);
  });

  it('explains before asking for the location when "locate me" is tapped', async () => {
    await render(<MapTab />, { wrapper });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(i18n.t('map.locate')));
    });
    expect(screen.getByText(i18n.t('map.locationBody'))).toBeTruthy();
    expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('opens on the alert zone instead of the whole country (DES-11)', async () => {
    useSession.setState({ status: 'signedIn', user: { id: 'me' } as PrivateUser });
    (notificationsApi.getZone as jest.Mock).mockResolvedValue({
      zone: {
        location: { lat: 41.1579, lng: -8.6291 },
        radiusM: 5000,
        enabled: true,
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    });
    api.items.mockResolvedValue({ items: [], truncated: false });
    await render(<MapTab />, { wrapper });

    const map = await screen.findByLabelText(i18n.t('map.mapLabel'));
    expect(map.props.initialRegion).toMatchObject({ latitude: 41.1579, longitude: -8.6291 });
    expect(map.props.initialRegion.latitudeDelta).toBeLessThanOrEqual(2);
  });

  it('without a zone, opens on the last region viewed (remembered on this phone)', async () => {
    const lisbon = { latitude: 38.72, longitude: -9.14, latitudeDelta: 0.2, longitudeDelta: 0.2 };
    useMapPrefs.setState({ lastRegion: lisbon });
    await render(<MapTab />, { wrapper });

    const map = await screen.findByLabelText(i18n.t('map.mapLabel'));
    expect(map.props.initialRegion).toEqual(lisbon);

    await act(async () => {
      fireEvent(map, 'regionChangeComplete', porto);
    });
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(useMapPrefs.getState().lastRegion).toEqual(porto);
  });

  it('filters in a single scrollable row, each type chip in its marker colour, no legend', async () => {
    await render(<MapTab />, { wrapper });
    expect(screen.queryByLabelText(i18n.t('map.legend'))).toBeNull();
    const alertChip = screen.getByRole('button', { name: i18n.t('map.typeALERT') });
    expect(alertChip).toHaveStyle({ backgroundColor: palettes.light.danger });
    expect(screen.getByRole('button', { name: i18n.t('map.typeFOUND') })).toHaveStyle({
      backgroundColor: palettes.light.success,
    });
    // Types and species share one horizontal list.
    expect(screen.getByLabelText(i18n.t('map.filters'))).toBeTruthy();
    expect(screen.getByRole('button', { name: i18n.t('animals.species.CAT') })).toBeTruthy();
  });
  describe('when the alert zone is slow', () => {
    const zone = {
      location: { lat: 41.1579, lng: -8.6291 },
      radiusM: 5000,
      enabled: true,
      updatedAt: '2026-10-01T00:00:00.000Z',
    };
    let resolveZone: (value: { zone: typeof zone }) => void;

    beforeEach(() => {
      useSession.setState({ status: 'signedIn', user: { id: 'me' } as PrivateUser });
      (notificationsApi.getZone as jest.Mock).mockImplementation(
        () => new Promise((resolve) => (resolveZone = resolve)),
      );
      api.items.mockResolvedValue({ items: [], truncated: false });
    });

    it('opens on a GPS fix that arrives before the zone (decision 65)', async () => {
      location.getForegroundPermissionsAsync.mockResolvedValueOnce({
        granted: true,
        status: 'granted',
        canAskAgain: true,
      });
      location.getLastKnownPositionAsync.mockResolvedValueOnce({
        coords: { latitude: 41.16, longitude: -8.62 },
      });
      await render(<MapTab />, { wrapper });

      const map = await screen.findByLabelText(i18n.t('map.mapLabel'));
      expect(map.props.initialRegion).toMatchObject({ latitude: 41.16, longitude: -8.62 });
      expect(mockAnimateToRegion).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: 41.16, longitude: -8.62 }),
        400,
      );

      // The zone arriving later does not pull the map away from the user.
      mockAnimateToRegion.mockClear();
      await act(async () => {
        resolveZone({ zone });
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
      expect(client.getQueryData(['zone'])).toEqual({ zone });
      expect(mockAnimateToRegion).not.toHaveBeenCalled();
    });

    it('does not hold the map back for long: opens, then moves to the zone when it arrives', async () => {
      await render(<MapTab />, { wrapper });
      expect(screen.queryByLabelText(i18n.t('map.mapLabel'))).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(ZONE_WAIT_MS);
      });
      const map = screen.getByLabelText(i18n.t('map.mapLabel'));
      expect(map.props.initialRegion).toEqual(PORTUGAL_REGION);

      await act(async () => {
        resolveZone({ zone });
      });
      await waitFor(() =>
        expect(mockAnimateToRegion).toHaveBeenCalledWith(
          expect.objectContaining({ latitude: 41.1579, longitude: -8.6291 }),
          400,
        ),
      );
    });

    it('opens at once while the zone query is paused offline', async () => {
      onlineManager.setOnline(false);
      try {
        await render(<MapTab />, { wrapper });
        expect(screen.getByLabelText(i18n.t('map.mapLabel')).props.initialRegion).toEqual(
          PORTUGAL_REGION,
        );
      } finally {
        onlineManager.setOnline(true);
      }
    });
  });
});
