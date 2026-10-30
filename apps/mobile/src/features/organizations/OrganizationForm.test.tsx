import { type OwnOrganization } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { myOrganizationApi } from '@/api/organizations';
import { initI18n } from '@/i18n';
import EditOrganizationScreen from '../../../app/profile/organization/edit';
import { ApiClientError } from '@/api/client';
import { ownOrg } from './test-fixtures';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, Stack: { Screen: () => null } }));
jest.mock('@/api/organizations', () => ({
  myOrganizationApi: { get: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() },
}));
const mockUsePin = jest.fn();
jest.mock('@/features/alerts/use-pin-location', () => ({
  // The pin starts at the saved place; a new request gets a pin placed by the user.
  usePinLocation: (initial: { lat: number; lng: number } | null, options: unknown) => {
    mockUsePin(initial, options);
    return {
      pin: initial ?? { lat: 41.15, lng: -8.61 },
      showLocationCard: false,
      location: { status: 'idle' },
      dismissAsk: jest.fn(),
      onChange: jest.fn(),
      locateMe: jest.fn(),
      locating: false,
    };
  },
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
jest.mock('@/features/alerts/LocationPicker', () => ({ LocationPicker: () => null }));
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
const notFound = new ApiClientError({ statusCode: 404, code: 'ORG_NOT_FOUND', message: 'none' });
const REVIEW_WARNING =
  'Mudar o nome, o tipo ou o NIF volta a pôr a organização em análise; até lá deixa de aparecer como verificada.';

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  const { useSession } = jest.requireActual('@/auth/session-store');
  useSession.setState({ status: 'signedIn', tokens: null, user: null });
});

async function renderScreen(org: OwnOrganization | null) {
  if (org) api.get.mockResolvedValue(org);
  else api.get.mockRejectedValue(notFound);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <EditOrganizationScreen />
    </QueryClientProvider>,
  );
  await screen.findByTestId('org-submit');
}

describe('organization request / edit form', () => {
  it('a new request explains the review and the public place, and validates before sending', async () => {
    await renderScreen(null);
    expect(screen.getByText(/A equipa Patudos confirma cada pedido/)).toBeTruthy();
    expect(screen.getByText(/Só a equipa Patudos vê o NIF/)).toBeTruthy();
    expect(screen.getByText('NIF (opcional)')).toBeTruthy();
    expect(screen.getByText('Enviar pedido')).toBeTruthy();
    // The public, exact pin is never pre-placed at the device position.
    expect(mockUsePin).toHaveBeenCalledWith(null, { autoLocate: false });

    await fireEvent.press(screen.getByTestId('org-submit'));
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.getAllByText('Campo obrigatório.').length).toBeGreaterThanOrEqual(4);

    await fireEvent.press(screen.getByTestId('org-kind-SHELTER'));
    await fireEvent.changeText(screen.getByTestId('org-name'), 'Abrigo da Maria');
    await fireEvent.changeText(screen.getByTestId('org-address'), 'Rua das Flores, 10, Porto');
    await fireEvent.changeText(screen.getByTestId('org-phone'), '912345678');
    await fireEvent.changeText(screen.getByTestId('org-website'), 'javascript:alert(1)');
    await fireEvent.changeText(screen.getByTestId('org-nif'), '123456780');
    await fireEvent.press(screen.getByTestId('org-submit'));
    expect(
      screen.getByText('Escreve um endereço que comece por http:// ou https://.'),
    ).toBeTruthy();
    expect(screen.getByText('Este NIF não é válido.')).toBeTruthy();
    expect(api.create).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('org-website'), 'https://example.org');
    await fireEvent.changeText(screen.getByTestId('org-nif'), '123456789');
    api.create.mockResolvedValue(ownOrg());
    await fireEvent.press(screen.getByTestId('org-submit'));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'SHELTER',
          name: 'Abrigo da Maria',
          website: 'https://example.org',
          nif: '123456789',
          location: { lat: 41.15, lng: -8.61 },
        }),
      ),
    );
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: '/profile/organization',
        params: { notice: 'submitted' },
      }),
    );
  });

  it('VERIFIED: the "back to review" notice only when the name, type or NIF changes', async () => {
    await renderScreen(ownOrg({ verificationStatus: 'VERIFIED' }));
    expect(screen.queryByText(REVIEW_WARNING)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('org-phone'), '+351222000111');
    expect(screen.queryByText(REVIEW_WARNING)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('org-name'), 'Patas Novas');
    expect(screen.getAllByText(REVIEW_WARNING)).toHaveLength(2);
    await fireEvent.changeText(screen.getByTestId('org-name'), 'Associação Patas de Exemplo');
    expect(screen.queryByText(REVIEW_WARNING)).toBeNull();
    await fireEvent.press(screen.getByTestId('org-kind-VET'));
    // Under the name and again next to the button.
    expect(screen.getAllByText(REVIEW_WARNING)).toHaveLength(2);
  });

  it('PENDING: no notice (it is already under review)', async () => {
    await renderScreen(ownOrg({ verificationStatus: 'PENDING' }));
    await fireEvent.changeText(screen.getByTestId('org-name'), 'Patas Novas');
    expect(screen.queryByText(REVIEW_WARNING)).toBeNull();
  });

  it('REJECTED: "Guardar e reenviar" sends the edit (PATCH) and goes back', async () => {
    await renderScreen(
      ownOrg({ verificationStatus: 'REJECTED', rejectionReason: 'Falta a morada completa.' }),
    );
    api.update.mockResolvedValue(ownOrg());
    await fireEvent.press(screen.getByText('Guardar e reenviar'));
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Associação Patas de Exemplo', nif: '123456789' }),
      ),
    );
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('an API error is shown and nothing is lost', async () => {
    await renderScreen(ownOrg());
    api.update.mockRejectedValue(
      new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' }),
    );
    await fireEvent.press(screen.getByText('Guardar'));
    expect(await screen.findByText('Sem ligação à internet.')).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
