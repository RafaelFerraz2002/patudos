import { type OwnOrganization } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import { ApiClientError } from '@/api/client';
import { myOrganizationApi } from '@/api/organizations';
import { initI18n } from '@/i18n';
import MyOrganizationScreen from '../../../app/profile/organization/index';
import { ownOrg, SLUG } from './test-fixtures';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
let mockParams: { notice?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));
jest.mock('@/api/organizations', () => ({
  myOrganizationApi: { get: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() },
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

const api = myOrganizationApi as jest.Mocked<typeof myOrganizationApi>;

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  const { useSession } = jest.requireActual('@/auth/session-store');
  useSession.setState({ status: 'signedIn', tokens: null, user: null });
});

async function renderScreen(org: OwnOrganization | null | Error) {
  if (org instanceof Error) api.get.mockRejectedValue(org);
  else if (org) api.get.mockResolvedValue(org);
  else
    api.get.mockRejectedValue(
      new ApiClientError({ statusCode: 404, code: 'ORG_NOT_FOUND', message: 'none' }),
    );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <MyOrganizationScreen />
    </QueryClientProvider>,
  );
}

describe('"A minha organização" (status screen)', () => {
  it('PENDING: under review, with the submitted notice after a request; edit and withdraw', async () => {
    mockParams = { notice: 'submitted' };
    await renderScreen(ownOrg());
    expect(await screen.findByText('Pedido em análise')).toBeTruthy();
    expect(screen.getByText('Pedido enviado. Avisamos-te quando for analisado.')).toBeTruthy();
    expect(screen.getByText('Em análise')).toBeTruthy();
    expect(screen.getByTestId('org-edit')).toBeTruthy();
    expect(screen.queryByTestId('org-share')).toBeNull();
    expect(screen.getByText('Retirar pedido')).toBeTruthy();
  });

  it('REJECTED: the reason and "Corrigir e reenviar"', async () => {
    await renderScreen(
      ownOrg({ verificationStatus: 'REJECTED', rejectionReason: 'Falta a morada completa.' }),
    );
    expect(await screen.findByText('Pedido não aprovado')).toBeTruthy();
    expect(screen.getByText('Motivo: Falta a morada completa.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('org-resubmit'));
    expect(mockRouter.push).toHaveBeenCalledWith('/profile/organization/edit');
  });

  it('VERIFIED: seal, "Ver perfil", "Partilhar página" with the web link, "Deixar de ser organização"', async () => {
    await renderScreen(
      ownOrg({ verificationStatus: 'VERIFIED', verifiedAt: '2026-10-30T10:00:00.000Z' }),
    );
    expect(await screen.findByText('Organização verificada')).toBeTruthy();
    expect(screen.getByText('Verificado')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('org-view-profile'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/organizations/[slug]',
      params: { slug: SLUG },
    });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await fireEvent.press(screen.getByTestId('org-share'));
    expect(share).toHaveBeenCalledWith({
      message: `Associação Patas de Exemplo no Patudos: http://localhost:3001/o/${SLUG}`,
    });
    expect(screen.getByText('Deixar de ser organização')).toBeTruthy();
    // Leaving a verified organization says what is lost (page, links, pin, verification).
    await fireEvent.press(screen.getByTestId('org-withdraw'));
    expect(screen.getByText(/os links e cartazes partilhados deixam de funcionar/)).toBeTruthy();
  });

  it('withdrawing asks first, then deletes and goes back', async () => {
    await renderScreen(ownOrg());
    await fireEvent.press(await screen.findByTestId('org-withdraw'));
    expect(screen.getByText('Retirar o pedido?')).toBeTruthy();
    expect(api.remove).not.toHaveBeenCalled();
    api.remove.mockResolvedValue(undefined);
    await fireEvent.press(screen.getByTestId('org-withdraw-confirm'));
    await waitFor(() => expect(api.remove).toHaveBeenCalled());
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('no organization: an empty state that leads to the request form', async () => {
    await renderScreen(null);
    await fireEvent.press(await screen.findByText('Pedir conta de organização'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/profile/organization/edit');
  });

  it('load error: retry', async () => {
    await renderScreen(new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'x' }));
    expect(await screen.findByText('Não foi possível carregar a tua organização.')).toBeTruthy();
  });
});
