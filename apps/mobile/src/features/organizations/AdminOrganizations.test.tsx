import { type AdminOrganization, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { adminApi } from '@/api/admin';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import AdminOrganizationScreen from '../../../app/admin/organizations/[id]';
import AdminOrganizationsScreen from '../../../app/admin/organizations/index';
import { adminOrg, ORG_ID, ORG_USER_ID } from './test-fixtures';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ id: '969b5d13-c883-40bc-8a04-f511f497201b' }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/admin', () => ({
  adminApi: { organizations: jest.fn(), organization: jest.fn(), reviewOrganization: jest.fn() },
}));
jest.mock('@/api/auth', () => ({ meApi: { get: jest.fn(() => new Promise(() => {})) } }));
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

const api = adminApi as jest.Mocked<typeof adminApi>;
const ADMIN_ID = '0f1e2d3c-4b5a-4968-8776-655443322110';
const admin = (id = ADMIN_ID, role: PrivateUser['role'] = 'ADMIN'): PrivateUser => ({
  id,
  displayName: 'Ana',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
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
  useSession.setState({ status: 'signedIn', tokens: null, user: admin() });
});

async function renderWith(node: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  await render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
}

describe('admin organization queue', () => {
  it('lists the requests under review and switches tabs', async () => {
    api.organizations.mockResolvedValue({ items: [adminOrg()], nextCursor: null });
    await renderWith(<AdminOrganizationsScreen />);
    expect(await screen.findByText('Associação Patas de Exemplo')).toBeTruthy();
    expect(screen.getByText(/Pedido por Paula Exemplo/)).toBeTruthy();
    expect(api.organizations).toHaveBeenCalledWith({ status: 'PENDING', cursor: undefined });
    await fireEvent.press(screen.getByText('Associação Patas de Exemplo'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/admin/organizations/[id]',
      params: { id: ORG_ID },
    });

    api.organizations.mockResolvedValue({ items: [], nextCursor: null });
    await fireEvent.press(screen.getByTestId('org-queue-REJECTED'));
    expect(await screen.findByText('Não há pedidos neste estado.')).toBeTruthy();
    expect(api.organizations).toHaveBeenCalledWith({ status: 'REJECTED', cursor: undefined });
  });

  it('not an admin: no access', async () => {
    useSession.setState({ status: 'signedIn', tokens: null, user: admin(ADMIN_ID, 'USER') });
    await renderWith(<AdminOrganizationsScreen />);
    expect(screen.getByText('Área reservada')).toBeTruthy();
    expect(api.organizations).not.toHaveBeenCalled();
  });
});

describe('admin organization detail', () => {
  async function renderDetail(org: AdminOrganization) {
    api.organization.mockResolvedValue(org);
    await renderWith(<AdminOrganizationScreen />);
    await screen.findByText('Associação Patas de Exemplo');
  }

  it('shows the private data (NIF, account email) to the admin', async () => {
    await renderDetail(adminOrg());
    expect(screen.getByText('123456789')).toBeTruthy();
    expect(screen.getByText('patas.exemplo@patudos.dev')).toBeTruthy();
    // What the admin checks: account age, the fixed public URL, and contacts that open.
    expect(screen.getByText('Conta criada')).toBeTruthy();
    expect(screen.getByText(adminOrg().shareUrl)).toBeTruthy();
    expect(screen.getAllByRole('link').length).toBeGreaterThanOrEqual(1);
  });

  it('rejecting needs a reason (10–500) before anything is sent', async () => {
    await renderDetail(adminOrg());
    await fireEvent.press(screen.getByTestId('org-reject'));
    await fireEvent.changeText(screen.getByTestId('org-review-reason'), 'curto');
    await fireEvent.press(screen.getByTestId('org-review-confirm'));
    expect(screen.getByText('Escreve um motivo com pelo menos 10 caracteres.')).toBeTruthy();
    expect(api.reviewOrganization).not.toHaveBeenCalled();

    api.reviewOrganization.mockResolvedValue(
      adminOrg({ verificationStatus: 'REJECTED', rejectionReason: 'Falta a morada completa.' }),
    );
    await fireEvent.changeText(screen.getByTestId('org-review-reason'), 'Falta a morada completa.');
    await fireEvent.press(screen.getByTestId('org-review-confirm'));
    await waitFor(() =>
      expect(api.reviewOrganization).toHaveBeenCalledWith(ORG_ID, {
        action: 'REJECT',
        reason: 'Falta a morada completa.',
      }),
    );
    expect(await screen.findByText('Pedido rejeitado.')).toBeTruthy();
  });

  it('approving asks to confirm, then approves', async () => {
    await renderDetail(adminOrg());
    api.reviewOrganization.mockResolvedValue(adminOrg({ verificationStatus: 'VERIFIED' }));
    await fireEvent.press(screen.getByTestId('org-approve'));
    expect(screen.getByText('Aprovar Associação Patas de Exemplo?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('org-approve-confirm'));
    await waitFor(() =>
      expect(api.reviewOrganization).toHaveBeenCalledWith(ORG_ID, {
        action: 'APPROVE',
        expectedUpdatedAt: adminOrg().updatedAt,
      }),
    );
    expect(await screen.findByText('Organização aprovada.')).toBeTruthy();
  });

  it('a VERIFIED one can be revoked', async () => {
    await renderDetail(adminOrg({ verificationStatus: 'VERIFIED' }));
    expect(screen.queryByTestId('org-approve')).toBeNull();
    expect(screen.getByTestId('org-revoke')).toBeTruthy();
  });

  it("no actions on the admin's own organization", async () => {
    useSession.setState({ status: 'signedIn', tokens: null, user: admin(ORG_USER_ID) });
    await renderDetail(adminOrg());
    expect(
      screen.getByText('Esta organização é tua: outro administrador tem de a analisar.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('org-approve')).toBeNull();
    expect(screen.queryByTestId('org-reject')).toBeNull();
  });
});
