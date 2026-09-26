import { type MapItem } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { mapApi } from '@/api/map';
import { i18n, initI18n } from '@/i18n';
import { MapTab } from './MapTab';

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
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const api = mapApi as jest.Mocked<typeof mapApi>;
const location = jest.requireMock('expo-location') as {
  requestForegroundPermissionsAsync: jest.Mock;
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
      types: 'ALERT,FOUND,SIGHTING',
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
});
