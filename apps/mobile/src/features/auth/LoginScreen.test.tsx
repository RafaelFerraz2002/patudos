import { LEGAL_VERSION, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { authApi } from '@/api/auth';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import {
  googleWebClientId,
  GoogleSignInError,
  signInWithGoogle,
  signOutOfGoogle,
} from '@/features/auth/google';
import { initI18n } from '@/i18n';
import LoginScreen from '../../../app/(auth)/login';

const mockRouter = {
  replace: jest.fn(),
  back: jest.fn(),
  push: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
  canDismiss: () => false,
  dismissAll: jest.fn(),
};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/auth', () => ({
  authApi: { login: jest.fn(), google: jest.fn(), providers: jest.fn() },
  meApi: { get: jest.fn(() => new Promise(() => {})) },
}));
jest.mock('@/features/auth/google', () => {
  const actual = jest.requireActual('@/features/auth/google');
  return {
    ...actual,
    googleWebClientId: jest.fn(),
    signInWithGoogle: jest.fn(),
    signOutOfGoogle: jest.fn(async () => {}),
    revokeGoogleAccess: jest.fn(async () => {}),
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
const CLIENT_ID = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';
const ACCOUNT = { idToken: 'g'.repeat(40), email: 'marta@gmail.com', name: 'Marta Sousa' };
const ORIGINAL_WEB = process.env.EXPO_PUBLIC_WEB_URL;

const user: PrivateUser = {
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Marta',
  avatar: null,
  createdAt: '2026-10-30T00:00:00.000Z',
  email: 'marta@gmail.com',
  phone: null,
  locale: 'pt-PT',
  role: 'USER',
  accountType: 'PERSONAL',
  healthReminders: true,
  authMethods: ['GOOGLE'],
  org: null,
};
const session = {
  user,
  tokens: { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
};
const apiError = (code: string, statusCode: number) =>
  new ApiClientError({ statusCode, code, message: code });

beforeAll(() => initI18n());
afterAll(() => {
  if (ORIGINAL_WEB === undefined) delete process.env.EXPO_PUBLIC_WEB_URL;
  else process.env.EXPO_PUBLIC_WEB_URL = ORIGINAL_WEB;
});
beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_WEB_URL = 'http://10.0.2.2:3001';
  jest.mocked(googleWebClientId).mockReturnValue(CLIENT_ID);
  api.providers.mockResolvedValue({ google: true });
  jest.mocked(signInWithGoogle).mockResolvedValue(ACCOUNT);
  useSession.setState({ status: 'signedOut', tokens: null, user: null });
});

async function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <LoginScreen />
    </QueryClientProvider>,
  );
}

async function pressGoogle() {
  await fireEvent.press(await screen.findByTestId('google-sign-in'));
}

describe('login — "Continuar com o Google" visibility', () => {
  it('hidden without the client ID (and the providers are not even asked)', async () => {
    jest.mocked(googleWebClientId).mockReturnValue(null);
    await renderScreen();
    expect(screen.getByTestId('login-submit')).toBeTruthy();
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
    expect(api.providers).not.toHaveBeenCalled();
  });

  it('hidden while the providers load and when the server says google: false', async () => {
    let answer!: (v: { google: boolean }) => void;
    api.providers.mockReturnValue(new Promise((r) => (answer = r)));
    await renderScreen();
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
    answer({ google: false });
    await waitFor(() => expect(api.providers).toHaveBeenCalled());
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
  });

  it('hidden when the providers request fails', async () => {
    api.providers.mockRejectedValue(apiError('NETWORK_ERROR', 0));
    await renderScreen();
    await waitFor(() => expect(api.providers).toHaveBeenCalled());
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
  });

  it('visible with the client ID and google: true, above the form with an "ou" separator', async () => {
    await renderScreen();
    expect(await screen.findByTestId('google-sign-in')).toBeTruthy();
    // The one-tap path comes first (review PROD-4).
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('"google-sign-in"')).toBeLessThan(tree.indexOf('"login-email"'));
    // The separator is decorative: hidden from screen readers.
    expect(screen.getByText('ou', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Continuar com o Google')).toBeTruthy();
  });
});

describe('login — signing in with Google', () => {
  it('sends the ID token and the locale, then leaves the auth stack', async () => {
    api.google.mockResolvedValue(session);
    await renderScreen();
    await pressGoogle();
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)/profile'));
    expect(api.google).toHaveBeenCalledWith({ idToken: ACCOUNT.idToken, locale: 'pt-PT' });
    expect(useSession.getState().status).toBe('signedIn');
  });

  it('a cancelled chooser sends nothing and shows no error', async () => {
    jest.mocked(signInWithGoogle).mockResolvedValue(null);
    await renderScreen();
    await pressGoogle();
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalled());
    expect(api.google).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('TERMS_REQUIRED → the new-account card; "Criar conta" repeats with the terms version', async () => {
    api.google.mockRejectedValueOnce(apiError('TERMS_REQUIRED', 422));
    await renderScreen();
    await pressGoogle();

    expect(await screen.findByText('Criar conta com o Google')).toBeTruthy();
    expect(screen.getByText('Ainda não há uma conta Patudos para marta@gmail.com.')).toBeTruthy();
    // The public name is shown before the account exists (review PROD-5).
    expect(
      screen.getByText('Vais aparecer como Marta Sousa. Podes mudar o nome em Editar perfil.'),
    ).toBeTruthy();
    expect(screen.getByText(/Ao criar conta aceitas os Termos de utilização/)).toBeTruthy();
    expect(screen.getByTestId('legal-terms')).toBeTruthy();
    expect(screen.getByTestId('legal-privacy')).toBeTruthy();
    expect(screen.queryByTestId('login-email')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    api.google.mockResolvedValueOnce(session);
    await fireEvent.press(screen.getByTestId('google-create-account'));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)/profile'));
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(api.google).toHaveBeenLastCalledWith({
      idToken: ACCOUNT.idToken,
      locale: 'pt-PT',
      termsVersion: LEGAL_VERSION,
    });
  });

  it('an expired token on the card closes it with the error, and the next tap picks again', async () => {
    api.google.mockRejectedValueOnce(apiError('TERMS_REQUIRED', 422));
    await renderScreen();
    await pressGoogle();
    api.google.mockRejectedValueOnce(apiError('INVALID_GOOGLE_TOKEN', 401));
    await fireEvent.press(await screen.findByTestId('google-create-account'));
    expect(
      await screen.findByText('Não foi possível confirmar a tua conta Google. Tenta outra vez.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('google-terms-card')).toBeNull();
    expect(screen.getByTestId('login-email')).toBeTruthy();
  });

  it('"Cancelar" on the card goes back to the form and signs out of Google', async () => {
    api.google.mockRejectedValueOnce(apiError('TERMS_REQUIRED', 422));
    await renderScreen();
    await pressGoogle();
    await fireEvent.press(await screen.findByTestId('google-cancel'));
    expect(screen.getByTestId('login-email')).toBeTruthy();
    expect(screen.queryByTestId('google-terms-card')).toBeNull();
    expect(signOutOfGoogle).toHaveBeenCalled();
  });

  it.each([
    [
      'GOOGLE_LINK_REQUIRES_PASSWORD',
      409,
      'Já existe uma conta Patudos com este email. Entra com a tua palavra-passe; se não a souberes, usa "Esqueci-me da palavra-passe".',
    ],
    [
      'GOOGLE_EMAIL_UNVERIFIED',
      403,
      'A tua conta Google não tem o email confirmado. Confirma-o no Google ou cria conta com email e palavra-passe.',
    ],
    ['GOOGLE_ACCOUNT_CONFLICT', 409, 'Esta conta Patudos já está ligada a outra conta Google.'],
    [
      'INVALID_GOOGLE_TOKEN',
      401,
      'Não foi possível confirmar a tua conta Google. Tenta outra vez.',
    ],
    ['ACCOUNT_SUSPENDED', 403, 'Esta conta está suspensa. Contacta-nos se achares que é um erro.'],
  ])('%s shows its message', async (code, status, text) => {
    api.google.mockRejectedValue(apiError(code, status));
    await renderScreen();
    await pressGoogle();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByTestId('google-sign-in')).toBeTruthy();
  });

  it('GOOGLE_SIGN_IN_DISABLED shows its message and hides the button', async () => {
    api.google.mockRejectedValue(apiError('GOOGLE_SIGN_IN_DISABLED', 404));
    await renderScreen();
    await pressGoogle();
    expect(
      await screen.findByText('Entrar com o Google não está disponível de momento.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
  });

  it('device-side failures: Play services and any other error', async () => {
    jest
      .mocked(signInWithGoogle)
      .mockRejectedValueOnce(new GoogleSignInError('playServices', 'PLAY_SERVICES_NOT_AVAILABLE'));
    await renderScreen();
    await pressGoogle();
    expect(
      await screen.findByText('Os serviços do Google Play não estão disponíveis neste telemóvel.'),
    ).toBeTruthy();

    jest.mocked(signInWithGoogle).mockRejectedValueOnce(new GoogleSignInError('failed', '10'));
    await pressGoogle();
    expect(
      await screen.findByText('Não foi possível entrar com o Google. Tenta outra vez.'),
    ).toBeTruthy();
    expect(api.google).not.toHaveBeenCalled();
  });
});

describe('login — password errors', () => {
  async function failLogin() {
    api.login.mockRejectedValue(apiError('INVALID_CREDENTIALS', 401));
    await fireEvent.changeText(screen.getByLabelText('Email'), 'marta@gmail.com');
    await fireEvent.changeText(screen.getByLabelText('Palavra-passe'), 'wrongpass');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText('Email ou palavra-passe incorretos.')).toBeTruthy();
  }

  it('INVALID_CREDENTIALS with the Google button visible adds the Google hint', async () => {
    await renderScreen();
    await screen.findByTestId('google-sign-in');
    await failLogin();
    expect(
      screen.getByText('Já entraste com o Google? Usa "Continuar com o Google".'),
    ).toBeTruthy();
  });

  it('no hint without Google', async () => {
    jest.mocked(googleWebClientId).mockReturnValue(null);
    await renderScreen();
    await failLogin();
    expect(screen.queryByTestId('login-google-hint')).toBeNull();
  });
});
