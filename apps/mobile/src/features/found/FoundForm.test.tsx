import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { initI18n } from '@/i18n';
import { FoundForm } from './FoundForm';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock('@/features/alerts/use-pin-location', () => ({
  usePinLocation: () => ({
    pin: null,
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

describe('FoundForm (PROD-19)', () => {
  it('starts with the photo ("Foto do animal"), then species, size, colours and the place', async () => {
    await render(<FoundForm />, { wrapper });
    const order = ['Foto do animal', 'Espécie', 'Porte', 'Cores', 'LOCATION PICKER'].map(position);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(position('Foto do animal')).toBeLessThan(position('Sexo'));
  });
});
