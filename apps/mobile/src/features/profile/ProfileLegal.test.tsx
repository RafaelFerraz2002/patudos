import { type AuthTokens, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import ProfileScreen from '../../../app/(tabs)/profile';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  Stack: { Screen: () => null },
}));
jest.mock('@/features/animals/MyAnimalsSection', () => ({ MyAnimalsSection: () => null }));
jest.mock('@/features/health/UpcomingCareCard', () => ({ UpcomingCareCard: () => null }));
jest.mock('@/features/profile/export-data', () => ({
  exportMyData: jest.fn(),
  SharingUnavailableError: class extends Error {},
}));
jest.mock('@/api/admin', () => ({
  adminApi: { organizations: jest.fn(async () => ({ items: [], nextCursor: null })) },
}));
jest.mock('@/api/auth', () => ({ meApi: { get: jest.fn(() => new Promise(() => {})) } }));
jest.mock('@/auth/user-storage', () => ({
  userStorage: { get: jest.fn(async () => null), set: jest.fn(async () => {}), clear: jest.fn() },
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

const ORIGINAL = process.env.EXPO_PUBLIC_WEB_URL;
const tokens: AuthTokens = { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) };
const user = (role: PrivateUser['role'] = 'USER'): PrivateUser => ({
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Ana Silva',
  avatar: null,
  createdAt: '2026-09-25T00:00:00.000Z',
  email: 'ana.silva@patudos.dev',
  phone: null,
  locale: 'pt-PT',
  role,
  accountType: 'PERSONAL',
  healthReminders: true,
  authMethods: ['PASSWORD'],
  org: null,
});

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(Linking.openURL).mockResolvedValue(true);
  process.env.EXPO_PUBLIC_WEB_URL = 'https://patudos.pt';
});
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.EXPO_PUBLIC_WEB_URL;
  else process.env.EXPO_PUBLIC_WEB_URL = ORIGINAL;
});

async function renderProfile() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <ProfileScreen />
    </QueryClientProvider>,
  );
}

describe('profile — legal links', () => {
  it('signed in: privacy and terms rows open the web pages', async () => {
    useSession.setState({ status: 'signedIn', tokens, user: user() });
    await renderProfile();
    const privacy = screen.getByTestId('profile-privacy');
    expect(screen.getByText('Política de privacidade')).toBeTruthy();
    expect(privacy.props.accessibilityHint).toBe('Abre no navegador');
    await fireEvent.press(privacy);
    expect(Linking.openURL).toHaveBeenCalledWith('https://patudos.pt/privacidade');
    await fireEvent.press(screen.getByTestId('profile-terms'));
    expect(Linking.openURL).toHaveBeenCalledWith('https://patudos.pt/termos');
  });

  it('signed out: the two links sit under sign in / register (the Play reviewer has no account)', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    await renderProfile();
    expect(screen.getByText('Iniciar sessão')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('legal-privacy'));
    expect(Linking.openURL).toHaveBeenCalledWith('https://patudos.pt/privacidade');
    expect(screen.getByTestId('legal-terms')).toBeTruthy();
  });

  it('without EXPO_PUBLIC_WEB_URL nothing legal shows', async () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    useSession.setState({ status: 'signedIn', tokens, user: user() });
    await renderProfile();
    expect(screen.queryByTestId('profile-privacy')).toBeNull();
    expect(screen.queryByTestId('profile-terms')).toBeNull();
  });

  it('without EXPO_PUBLIC_WEB_URL the signed-out links hide too', async () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    await renderProfile();
    expect(screen.queryByTestId('legal-privacy')).toBeNull();
  });
});

describe('profile — admin statistics entry', () => {
  it('only an ADMIN sees "Estatísticas", before the reports queue ("Moderação")', async () => {
    useSession.setState({ status: 'signedIn', tokens, user: user('ADMIN') });
    await renderProfile();
    const stats = screen.getByTestId('admin-stats');
    expect(screen.getByText('Estatísticas')).toBeTruthy();
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel as string | undefined);
    expect(labels).toContain('Moderação');
    expect(labels.indexOf('Estatísticas')).toBeLessThan(labels.indexOf('Moderação'));
    await fireEvent.press(stats);
    expect(mockPush).toHaveBeenCalledWith('/admin/stats');
  });

  it('a USER does not', async () => {
    useSession.setState({ status: 'signedIn', tokens, user: user('USER') });
    await renderProfile();
    expect(screen.queryByTestId('admin-stats')).toBeNull();
    expect(screen.queryByText('Estatísticas')).toBeNull();
  });
});
