import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { initI18n } from '@/i18n';
import { FoundForm } from './FoundForm';
import { useCreateFoundReport } from './queries';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
let mockPin: { lat: number; lng: number } | null = null;
jest.mock('@/features/alerts/use-pin-location', () => ({
  usePinLocation: () => ({
    pin: mockPin,
    showLocationCard: false,
    location: { status: 'idle' },
    dismissAsk: jest.fn(),
    onChange: jest.fn(),
    locateMe: jest.fn(),
    locating: false,
  }),
}));
jest.mock('@/features/animals/use-photo-uploads', () => ({
  usePhotoUploads: () => ({
    tiles: [],
    photos: [],
    entries: [],
    uploading: false,
    permissionPrompt: null,
    add: jest.fn(),
    remove: jest.fn(),
    retry: jest.fn(),
    dismissPermission: jest.fn(),
    confirmPermission: jest.fn(),
  }),
}));
jest.mock('@/features/alerts/LocationPicker', () => {
  const { Text } = jest.requireActual('react-native');
  return { LocationPicker: () => <Text>LOCATION PICKER</Text> };
});
jest.mock('@/features/alerts/DateTimeField', () => ({ DateTimeField: () => null }));
jest.mock('@/notifications/push-prompt', () => ({ askForPushAt: jest.fn(async () => {}) }));
jest.mock('@/api/places', () => ({
  placesApi: { guidance: jest.fn(() => new Promise(() => {})) },
}));
jest.mock('./queries', () => ({ useCreateFoundReport: jest.fn() }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
jest.mock('@/auth/user-storage', () => ({
  userStorage: { get: jest.fn(async () => null), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

// gcTime: Infinity, so no 5-minute cache timer keeps jest alive after the suite.
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Position of a text in the rendered tree (document order). */
function position(text: string): number {
  const index = JSON.stringify(screen.toJSON()).indexOf(text);
  if (index < 0) throw new Error(`"${text}" not rendered`);
  return index;
}

beforeAll(() => {
  initI18n();
});
beforeEach(() => {
  mockPin = null;
  (useCreateFoundReport as jest.Mock).mockReturnValue({ mutate: jest.fn(), isPending: false });
});
afterEach(() => jest.mocked(NetInfo.addEventListener).mockImplementation(() => jest.fn()));

describe('FoundForm (PROD-19)', () => {
  it('starts with the photo ("Foto do animal"), then species, size, colours and the place', async () => {
    await render(<FoundForm />, { wrapper });
    const order = ['Foto do animal', 'Espécie', 'Porte', 'Cores', 'LOCATION PICKER'].map(position);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(position('Foto do animal')).toBeLessThan(position('Sexo'));
  });
});

describe('FoundForm queued offline (found guidance, R10)', () => {
  it('shows the guidance with the pin and custody between the notice and "Voltar"', async () => {
    mockPin = { lat: 41.157_94, lng: -8.629_12 };
    // NetInfo says offline as soon as the card subscribes.
    jest.mocked(NetInfo.addEventListener).mockImplementation((listener) => {
      (listener as (s: { isConnected: boolean; isInternetReachable: boolean }) => void)({
        isConnected: false,
        isInternetReachable: false,
      });
      return jest.fn();
    });
    const mutate = jest.fn((_vars, { onSuccess }) => onSuccess({ queued: true }));
    (useCreateFoundReport as jest.Mock).mockReturnValue({ mutate, isPending: false });
    await render(<FoundForm />, { wrapper });
    await fireEvent.press(screen.getByTestId('found-species-DOG'));
    await fireEvent.press(screen.getByTestId('found-size-MEDIUM'));
    await fireEvent.press(screen.getByTestId('found-color-BROWN'));
    expect(screen.queryByTestId('found-guidance')).toBeNull();
    await fireEvent.press(screen.getByTestId('found-submit'));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('found-guidance')).toBeTruthy();
    expect(screen.getByText('Leva-o a um veterinário para ler o microchip')).toBeTruthy();
    // No network yet: the list waits (never the "could not load" error).
    expect(
      screen.getByText('Sem rede. A lista de locais aparece quando voltares a ter ligação.'),
    ).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar os locais.')).toBeNull();
    const queued = position('Sem rede: o registo fica guardado');
    const guidance = position('Leva-o a um veterinário');
    expect(queued).toBeLessThan(guidance);
    expect(guidance).toBeLessThan(position('"Voltar"'));
  });

  it('no guidance before the report is sent', async () => {
    mockPin = { lat: 41.15, lng: -8.62 };
    await render(<FoundForm />, { wrapper });
    expect(screen.queryByTestId('found-guidance')).toBeNull();
  });
});
