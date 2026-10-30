import type { AuthTokens, PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { useOutbox } from '@/offline/outbox-store';
import DeleteAccountScreen from '../../../app/profile/delete-account';

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: jest.fn(), back: jest.fn(), push: jest.fn() }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/auth', () => ({
  meApi: { get: jest.fn(), update: jest.fn(), delete: jest.fn(), export: jest.fn() },
}));
jest.mock('@/api/client', () => {
  const actual = jest.requireActual('@/api/client');
  return { ...actual, apiFetch: jest.fn().mockResolvedValue(undefined) };
});
jest.mock('@/auth/user-storage', () => ({
  userStorage: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/offline/outbox-runner', () => ({ flushOutbox: jest.fn() }));
jest.mock('@/offline/outbox-photos', () => ({ dropPhotos: jest.fn(), stashPhotos: jest.fn() }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const api = meApi as jest.Mocked<typeof meApi>;
const tokens: AuthTokens = { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) };
const user: PrivateUser = {
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Carla',
  avatar: null,
  createdAt: '2026-09-25T00:00:00.000Z',
  email: 'carla@example.com',
  phone: null,
  locale: 'pt-PT',
  role: 'USER',
  accountType: 'PERSONAL',
  healthReminders: true,
  authMethods: ['PASSWORD'],
  org: null,
};

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ status: 'signedIn', tokens, user });
  useOutbox.setState({ items: [] });
  useOutbox.getState().enqueue({
    id: 'k1',
    kind: 'alert',
    userId: user.id,
    body: {
      animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
      lastSeenAt: '2026-09-26T10:00:00.000Z',
      lastSeenLocation: { lat: 41.15, lng: -8.61 },
    },
    photoUris: [],
  });
});

async function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={queryClient}>
      <DeleteAccountScreen />
    </QueryClientProvider>,
  );
}

describe('DeleteAccountScreen with unsent offline creations', () => {
  it('asks before deleting and only deletes after "Sair e apagar"', async () => {
    api.delete.mockResolvedValue(undefined);
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('Palavra-passe'), 'secret123');
    await fireEvent.press(screen.getByText('Apagar a minha conta'));

    expect(screen.getByText('Tens 1 envio por fazer')).toBeTruthy();
    expect(api.delete).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('Sair e apagar'));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('secret123'));
    await waitFor(() => expect(useOutbox.getState().items).toEqual([]));
  });
});
