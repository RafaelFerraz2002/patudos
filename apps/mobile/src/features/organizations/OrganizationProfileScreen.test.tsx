import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { Linking } from 'react-native';
import { ApiClientError } from '@/api/client';
import { organizationsApi } from '@/api/organizations';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import OrganizationProfileScreen from '../../../app/organizations/[slug]';
import { foundReport, publicOrg, SLUG } from './test-fixtures';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ slug: 'associacao-patas-de-exemplo' }),
  // Renders the header button, so "Denunciar" can be pressed.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => ReactNode } }) =>
      options?.headerRight ? options.headerRight() : null,
  },
}));
jest.mock('@/api/organizations', () => ({
  organizationsApi: { get: jest.fn(), foundReports: jest.fn() },
}));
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

const api = organizationsApi as jest.Mocked<typeof organizationsApi>;

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ status: 'signedOut', tokens: null, user: null });
  api.foundReports.mockResolvedValue({ items: [], nextCursor: null });
});

async function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <OrganizationProfileScreen />
    </QueryClientProvider>,
  );
}

describe('OrganizationProfileScreen', () => {
  it('shows loading, then the organization with its seal, contacts, hours and taken-in animals', async () => {
    // Held by the test: a promise resolved up front can settle inside the async render, and
    // the loading state is gone before it is checked (#80).
    let respond!: (org: typeof publicOrg) => void;
    api.get.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    api.foundReports.mockResolvedValue({ items: [foundReport()], nextCursor: null });
    await renderScreen();
    expect(screen.getByText('A carregar…')).toBeTruthy();

    respond(publicOrg);
    expect(await screen.findByText('Associação Patas de Exemplo')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith(SLUG);
    expect(screen.getByText('Verificado')).toBeTruthy();
    expect(screen.getByText('Associação')).toBeTruthy();
    expect(screen.getByText('Segunda a sexta: 10h–18h\nSábado: 10h–13h')).toBeTruthy();
    expect(screen.getByText('Animais recolhidos')).toBeTruthy();
    expect(await screen.findByText('Cão')).toBeTruthy();
    expect(api.foundReports).toHaveBeenCalledWith(SLUG, undefined);

    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await fireEvent.press(screen.getByTestId('org-website'));
    expect(open).toHaveBeenCalledWith('https://example.org/patas-de-exemplo');
    await fireEvent.press(screen.getByTestId('org-email'));
    expect(open).toHaveBeenCalledWith('mailto:geral@example.org');
    await fireEvent.press(screen.getByTestId('org-call'));
    expect(open).toHaveBeenCalledWith('tel:+351200000001');
  });

  it('no taken-in animals: an empty line, no error', async () => {
    api.get.mockResolvedValue({ ...publicOrg, website: null, contactEmail: null });
    await renderScreen();
    expect(
      await screen.findByText('Neste momento não há animais recolhidos publicados.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('org-website')).toBeNull();
    expect(screen.queryByTestId('org-email')).toBeNull();
  });

  it('404: "Organização não encontrada"', async () => {
    api.get.mockRejectedValue(
      new ApiClientError({ statusCode: 404, code: 'ORG_NOT_FOUND', message: 'nope' }),
    );
    await renderScreen();
    expect(await screen.findByText('Organização não encontrada')).toBeTruthy();
  });

  it('other errors: retry', async () => {
    api.get.mockRejectedValueOnce(
      new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' }),
    );
    await renderScreen();
    expect(await screen.findByText('Não foi possível carregar a organização.')).toBeTruthy();
    api.get.mockResolvedValue(publicOrg);
    await fireEvent.press(screen.getByText('Tentar novamente'));
    expect(await screen.findByText('Associação Patas de Exemplo')).toBeTruthy();
  });

  it('"Denunciar" without a session goes to sign in', async () => {
    api.get.mockResolvedValue(publicOrg);
    await renderScreen();
    await screen.findByText('Associação Patas de Exemplo');
    await fireEvent.press(screen.getByLabelText('Denunciar'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/(auth)/login'));
  });
});
