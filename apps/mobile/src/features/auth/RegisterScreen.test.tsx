import { LEGAL_VERSION, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { authApi } from '@/api/auth';
import { googleWebClientId, signInWithGoogle } from '@/features/auth/google';
import { initI18n } from '@/i18n';
import RegisterScreen from '../../../app/(auth)/register';

jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: jest.fn(),
    back: jest.fn(),
    push: jest.fn(),
    canGoBack: () => true,
    canDismiss: () => false,
    dismissAll: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/auth', () => ({
  authApi: { register: jest.fn(), google: jest.fn(), providers: jest.fn() },
  meApi: { get: jest.fn(() => new Promise(() => {})) },
}));
jest.mock('@/features/auth/google', () => {
  const actual = jest.requireActual('@/features/auth/google');
  return {
    ...actual,
    googleWebClientId: jest.fn(() => null),
    signInWithGoogle: jest.fn(),
    signOutOfGoogle: jest.fn(async () => {}),
  };
});
jest.mock('@/auth/user-storage', () => ({
  userStorage: { get: jest.fn(async () => null), set: jest.fn(async () => {}), clear: jest.fn() },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(async () => {}), clear: jest.fn() },
}));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const api = authApi as jest.Mocked<typeof authApi>;
const ORIGINAL = process.env.EXPO_PUBLIC_WEB_URL;
const NOTE =
  'Ao criar conta aceitas os Termos de utilização e confirmas que leste a Política de privacidade. Podes apagar a conta a qualquer momento.';

const user: PrivateUser = {
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Marta',
  avatar: null,
  createdAt: '2026-10-30T00:00:00.000Z',
  email: 'marta@example.com',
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
  jest.mocked(Linking.openURL).mockResolvedValue(true);
  jest.mocked(googleWebClientId).mockReturnValue(null);
  process.env.EXPO_PUBLIC_WEB_URL = 'http://10.0.2.2:3001';
});
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.EXPO_PUBLIC_WEB_URL;
  else process.env.EXPO_PUBLIC_WEB_URL = ORIGINAL;
});

async function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <RegisterScreen />
    </QueryClientProvider>,
  );
}

describe('register screen — legal', () => {
  it('shows the terms note with links to the terms and the privacy policy', async () => {
    await renderScreen();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(screen.queryByText(/ficam na UE/)).toBeNull();
    const terms = screen.getByTestId('legal-terms');
    const privacy = screen.getByTestId('legal-privacy');
    expect(terms.props.accessibilityHint).toBe('Abre no navegador');

    await fireEvent.press(terms);
    expect(Linking.openURL).toHaveBeenCalledWith('http://10.0.2.2:3001/termos');
    await fireEvent.press(privacy);
    expect(Linking.openURL).toHaveBeenCalledWith('http://10.0.2.2:3001/privacidade');
  });

  it('without EXPO_PUBLIC_WEB_URL: the note stays, the links hide', async () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    await renderScreen();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(screen.queryByTestId('legal-terms')).toBeNull();
    expect(screen.queryByTestId('legal-privacy')).toBeNull();
  });

  it('sends the accepted terms version with the registration', async () => {
    api.register.mockResolvedValue({
      user,
      tokens: { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    });
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Marta');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'marta@example.com');
    await fireEvent.changeText(screen.getByLabelText('Palavra-passe'), 'patudos123');
    await fireEvent.changeText(screen.getByLabelText('Confirmar palavra-passe'), 'patudos123');
    await fireEvent.press(screen.getByTestId('register-submit'));
    await waitFor(() => expect(api.register).toHaveBeenCalled());
    expect(api.register.mock.calls[0]![0]).toMatchObject({
      email: 'marta@example.com',
      displayName: 'Marta',
      termsVersion: LEGAL_VERSION,
    });
  });
});

describe('register screen — Google', () => {
  const CLIENT_ID = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';

  it('hidden without the client ID', async () => {
    await renderScreen();
    expect(screen.getByTestId('register-submit')).toBeTruthy();
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
  });

  async function googleReady() {
    jest.mocked(googleWebClientId).mockReturnValue(CLIENT_ID);
    api.providers.mockResolvedValue({ google: true });
    jest
      .mocked(signInWithGoogle)
      .mockResolvedValue({ idToken: 'g'.repeat(40), email: 'm@gmail.com', name: 'Marta Sousa' });
    api.google.mockResolvedValue({
      user: { ...user, authMethods: ['GOOGLE'] },
      tokens: { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    });
    await renderScreen();
    return screen.findByTestId('google-sign-in');
  }

  it('sends the accepted terms version at once (the note sits right above Google, first)', async () => {
    const button = await googleReady();
    // Order: terms note → Google → form (review PROD-4/DES-1).
    const tree = JSON.stringify(screen.toJSON());
    const note = tree.indexOf('Ao criar conta aceitas');
    expect(note).toBeGreaterThan(-1);
    expect(note).toBeLessThan(tree.indexOf('"google-sign-in"'));
    expect(tree.indexOf('"google-sign-in"')).toBeLessThan(tree.indexOf('"register-name"'));
    expect(screen.getAllByText(/Ao criar conta aceitas/)).toHaveLength(1);

    await fireEvent.press(button);
    await waitFor(() => expect(api.google).toHaveBeenCalled());
    expect(api.google).toHaveBeenCalledWith({
      idToken: 'g'.repeat(40),
      locale: 'pt-PT',
      termsVersion: LEGAL_VERSION,
    });
    expect(api.register).not.toHaveBeenCalled();
  });

  it('sends the name typed in "Nome" when it is valid (review PROD-5)', async () => {
    const button = await googleReady();
    await fireEvent.changeText(screen.getByTestId('register-name'), '  Rafa ');
    await fireEvent.press(button);
    await waitFor(() => expect(api.google).toHaveBeenCalled());
    expect(api.google).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Rafa' }));
  });
});
