import { type Alert, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { alertsApi } from '@/api/alerts';
import { type Animal } from '@/api/animals';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { AlertForm } from './AlertForm';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
}));
jest.mock('@/api/alerts', () => ({ alertsApi: { mine: jest.fn(), create: jest.fn() } }));
jest.mock('./use-pin-location', () => ({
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
jest.mock('./LocationPicker', () => ({ LocationPicker: () => null }));
jest.mock('./DateTimeField', () => ({ DateTimeField: () => null }));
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

const api = alertsApi as jest.Mocked<typeof alertsApi>;

const animal = (id: string, name: string, marks: string | null = null) =>
  ({ id, name, distinctiveMarks: marks }) as Animal;
const MIA = animal('a1', 'Mia', 'Orelha cortada');
const BOLINHAS = animal('a2', 'Bolinhas');
const activeAlertFor = (animalId: string) =>
  ({ id: `alert-${animalId}`, status: 'ACTIVE', animal: { id: animalId } }) as Alert;

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({ status: 'signedIn', user: { id: 'me' } as PrivateUser });
});

describe('AlertForm animal picker (DES-10)', () => {
  it('an animal with an ACTIVE alert is disabled, with "Já tem alerta ativo · Abrir"', async () => {
    api.mine.mockResolvedValue({ items: [activeAlertFor('a2')], nextCursor: null });
    await render(<AlertForm animals={[MIA, BOLINHAS]} />, { wrapper });

    const link = await screen.findByRole('link', { name: 'Já tem alerta ativo · Abrir' });
    expect(screen.getByRole('button', { name: 'Bolinhas' })).toBeDisabled();
    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/alerts/[id]',
      params: { id: 'alert-a2' },
    });
  });

  it('auto-selects the only eligible animal (and prefills its marks)', async () => {
    api.mine.mockResolvedValue({ items: [activeAlertFor('a2')], nextCursor: null });
    await render(<AlertForm animals={[MIA, BOLINHAS]} />, { wrapper });

    await screen.findByRole('link', { name: 'Já tem alerta ativo · Abrir' });
    expect(screen.getByRole('button', { name: 'Mia' }).props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getByDisplayValue('Orelha cortada')).toBeTruthy();
  });

  it('with two eligible animals, none is preselected', async () => {
    api.mine.mockResolvedValue({ items: [], nextCursor: null });
    await render(<AlertForm animals={[MIA, BOLINHAS]} />, { wrapper });
    await screen.findByRole('button', { name: 'Mia' });
    expect(screen.getByRole('button', { name: 'Mia' }).props.accessibilityState.selected).toBe(
      false,
    );
    expect(screen.queryByRole('link', { name: 'Já tem alerta ativo · Abrir' })).toBeNull();
  });

  it('a requested animal (?animalId) that already has an alert is not kept selected, nor swapped for another', async () => {
    api.mine.mockResolvedValue({ items: [activeAlertFor('a2')], nextCursor: null });
    await render(<AlertForm animals={[MIA, BOLINHAS]} initialAnimalId="a2" />, { wrapper });
    await screen.findByRole('link', { name: 'Já tem alerta ativo · Abrir' });
    expect(screen.getByRole('button', { name: 'Bolinhas' }).props.accessibilityState.selected).toBe(
      false,
    );
    // The owner asked for Bolinhas: publishing for Mia (at home) must be a deliberate choice.
    expect(screen.getByRole('button', { name: 'Mia' }).props.accessibilityState.selected).toBe(
      false,
    );
    expect(screen.queryByDisplayValue('Orelha cortada')).toBeNull();
  });
});
