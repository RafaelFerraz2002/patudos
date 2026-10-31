import type { AuthTokens, PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { authApi, meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { googleWebClientId, revokeGoogleAccess, signInWithGoogle } from '@/features/auth/google';
import { initI18n } from '@/i18n';
import { useOutbox } from '@/offline/outbox-store';
import { ApiClientError } from '@/api/client';
import { myOrganizationApi } from '@/api/organizations';
import { ownOrg } from '@/features/organizations/test-fixtures';
import DeleteAccountScreen from '../../../app/profile/delete-account';

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: jest.fn(), back: jest.fn(), push: jest.fn() }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/auth', () => ({
  authApi: { providers: jest.fn() },
  meApi: { get: jest.fn(), update: jest.fn(), delete: jest.fn(), export: jest.fn() },
}));
jest.mock('@/features/auth/google', () => {
  const actual = jest.requireActual('@/features/auth/google');
  return {
    ...actual,
    googleWebClientId: jest.fn(() => null),
    signInWithGoogle: jest.fn(),
    signOutOfGoogle: jest.fn(async () => {}),
    revokeGoogleAccess: jest.fn(async () => {}),
  };
});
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
jest.mock('@/api/organizations', () => ({
  myOrganizationApi: { get: jest.fn() },
  organizationsApi: {},
}));
jest.mock('@/offline/outbox-runner', () => ({ flushOutbox: jest.fn() }));
jest.mock('@/offline/outbox-photos', () => ({ dropPhotos: jest.fn(), stashPhotos: jest.fn() }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const api = meApi as jest.Mocked<typeof meApi>;
const CLIENT_ID = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';
const ORIGINAL_WEB = process.env.EXPO_PUBLIC_WEB_URL;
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
afterAll(() => {
  if (ORIGINAL_WEB === undefined) delete process.env.EXPO_PUBLIC_WEB_URL;
  else process.env.EXPO_PUBLIC_WEB_URL = ORIGINAL_WEB;
});
beforeEach(() => {
  jest.clearAllMocks();
  // The profile comes from the session store (GET /me stays pending).
  api.get.mockReturnValue(new Promise(() => {}));
  jest.mocked(googleWebClientId).mockReturnValue(null);
  jest.mocked(authApi.providers).mockResolvedValue({ google: true });
  jest.mocked(Linking.openURL).mockResolvedValue(true);
  process.env.EXPO_PUBLIC_WEB_URL = 'http://10.0.2.2:3001';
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
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith({ password: 'secret123' }));
    await waitFor(() => expect(useOutbox.getState().items).toEqual([]));
  });
});

function googleOn() {
  jest.mocked(googleWebClientId).mockReturnValue(CLIENT_ID);
}

describe('DeleteAccountScreen by sign-in method', () => {
  it('password account: the password form, no Google', async () => {
    googleOn();
    await renderScreen();
    expect(screen.getByLabelText('Palavra-passe')).toBeTruthy();
    expect(screen.queryByTestId('delete-account-google')).toBeNull();
    expect(screen.queryByTestId('delete-account-use-google')).toBeNull();
  });

  it('Google-only account: confirms with Google, deletes with the token, revokes, signs out', async () => {
    googleOn();
    useSession.setState({ user: { ...user, authMethods: ['GOOGLE'] } });
    jest
      .mocked(signInWithGoogle)
      .mockResolvedValue({ idToken: 'g'.repeat(40), email: 'carla@gmail.com', name: null });
    api.delete.mockResolvedValue(undefined);
    await renderScreen();
    expect(screen.queryByLabelText('Palavra-passe')).toBeNull();
    const button = await screen.findByTestId('delete-account-google');
    expect(
      screen.getByText('Para confirmar, escolhe a conta Google ligada ao Patudos.'),
    ).toBeTruthy();
    expect(button.props.accessibilityLabel).toBe('Confirmar com o Google e apagar');

    await fireEvent.press(button);
    expect(screen.getByText('Tens 1 envio por fazer')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Sair e apagar'));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith({ googleIdToken: 'g'.repeat(40) }));
    await waitFor(() => expect(revokeGoogleAccess).toHaveBeenCalled());
    await waitFor(() => expect(useSession.getState().status).toBe('signedOut'));
  });

  it('Google-only account: another Google account shows the mismatch error', async () => {
    googleOn();
    useOutbox.setState({ items: [] });
    useSession.setState({ user: { ...user, authMethods: ['GOOGLE'] } });
    jest
      .mocked(signInWithGoogle)
      .mockResolvedValue({ idToken: 'h'.repeat(40), email: 'other@gmail.com', name: null });
    api.delete.mockRejectedValue(
      new ApiClientError({ statusCode: 401, code: 'GOOGLE_ACCOUNT_MISMATCH', message: 'x' }),
    );
    await renderScreen();
    await fireEvent.press(await screen.findByTestId('delete-account-google'));
    expect(
      await screen.findByText('Essa não é a conta Google ligada a esta conta Patudos.'),
    ).toBeTruthy();
    expect(revokeGoogleAccess).not.toHaveBeenCalled();
    expect(useSession.getState().status).toBe('signedIn');
  });

  it('Google-only account without Google available: notice and the deletion request link', async () => {
    useSession.setState({ user: { ...user, authMethods: ['GOOGLE'] } });
    await renderScreen();
    expect(screen.queryByTestId('delete-account-google')).toBeNull();
    expect(screen.getByText(/Entrar com o Google está desligado/)).toBeTruthy();
    expect(screen.getByText('Pedir o apagamento por email')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-account-request'));
    expect(Linking.openURL).toHaveBeenCalledWith('http://10.0.2.2:3001/privacidade#apagar-conta');
  });

  it('both methods: the form, plus "Confirmar com o Google em vez disso"', async () => {
    googleOn();
    useSession.setState({ user: { ...user, authMethods: ['PASSWORD', 'GOOGLE'] } });
    await renderScreen();
    expect(screen.getByLabelText('Palavra-passe')).toBeTruthy();
    await fireEvent.press(await screen.findByText('Confirmar com o Google em vez disso'));
    expect(screen.getByTestId('delete-account-google')).toBeTruthy();
    expect(screen.queryByLabelText('Palavra-passe')).toBeNull();
    // And back (review DES-4).
    await fireEvent.press(screen.getByTestId('delete-account-use-password'));
    expect(screen.getByLabelText('Palavra-passe')).toBeTruthy();
  });

  it('Google-only account: a spinner while the providers load', async () => {
    googleOn();
    useSession.setState({ user: { ...user, authMethods: ['GOOGLE'] } });
    jest.mocked(authApi.providers).mockReturnValue(new Promise(() => {}));
    await renderScreen();
    expect(screen.getByTestId('delete-account-google-checking')).toBeTruthy();
    expect(screen.queryByText(/Entrar com o Google está desligado/)).toBeNull();
  });

  it('Google-only account: a failed providers request offers "Tentar novamente", not "desligado"', async () => {
    googleOn();
    useSession.setState({ user: { ...user, authMethods: ['GOOGLE'] } });
    jest
      .mocked(authApi.providers)
      .mockRejectedValue(
        new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'x' }),
      );
    await renderScreen();
    const retry = await screen.findByTestId('delete-account-google-retry', {}, { timeout: 5000 });
    expect(screen.getByText(/Não foi possível confirmar se podes usar o Google/)).toBeTruthy();
    expect(screen.queryByText(/Entrar com o Google está desligado/)).toBeNull();

    jest.mocked(authApi.providers).mockResolvedValue({ google: true });
    await fireEvent.press(retry);
    expect(await screen.findByTestId('delete-account-google')).toBeTruthy();
  }, 10_000);
});

describe('DeleteAccountScreen for an organization (final review FDES-02)', () => {
  it('a verified organization is told its public page and seal go too', async () => {
    useSession.setState({ user: { ...user, accountType: 'ORGANIZATION' } });
    jest
      .mocked(myOrganizationApi.get)
      .mockResolvedValue(ownOrg({ verificationStatus: 'VERIFIED' }));
    await renderScreen();
    expect(await screen.findByTestId('delete-account-org-note')).toHaveTextContent(
      /A página pública de Associação Patas de Exemplo/,
    );
  });

  it('a personal account sees no organization note and never asks for one', async () => {
    await renderScreen();
    expect(screen.getByText(/boletins de saúde/)).toBeTruthy();
    expect(screen.queryByTestId('delete-account-org-note')).toBeNull();
    expect(myOrganizationApi.get).not.toHaveBeenCalled();
  });
});
