import { type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { animalsApi } from '@/api/animals';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import NewAlertScreen from '../../../app/alerts/new';
import NewAnimalScreen from '../../../app/animals/new';

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), back: jest.fn() };
let mockParams: Record<string, string | undefined> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));
jest.mock('@/api/animals', () => ({ animalsApi: { create: jest.fn(), listMine: jest.fn() } }));
jest.mock('@/api/auth', () => ({ meApi: { get: jest.fn(async () => ({ id: 'me' })) } }));
jest.mock('@/features/animals/AnimalForm', () => ({
  AnimalForm: ({ onSubmit }: { onSubmit: (d: unknown) => void }) => {
    const { Pressable: MockPressable, Text: MockText } = jest.requireActual('react-native');
    return (
      <MockPressable
        accessibilityRole="button"
        onPress={() => onSubmit({ body: { name: 'Bolinhas', species: 'DOG' }, photoIds: [] })}
      >
        <MockText>save-animal</MockText>
      </MockPressable>
    );
  },
}));
jest.mock('@/features/alerts/AlertForm', () => ({
  AlertForm: ({ initialAnimalId }: { initialAnimalId?: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText>alert-form:{initialAnimalId}</MockText>;
  },
}));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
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

const api = animalsApi as jest.Mocked<typeof animalsApi>;
const ANIMAL = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: 'me' } as PrivateUser,
  });
  api.create.mockResolvedValue({ id: ANIMAL } as Awaited<ReturnType<typeof api.create>>);
});

describe('"Desapareceu o meu animal" without animals', () => {
  it('the empty alert screen opens the animal form flagged as coming from the alert', async () => {
    api.listMine.mockResolvedValue([]);
    await render(<NewAlertScreen />, { wrapper });

    await fireEvent.press(await screen.findByText('Adicionar animal'));
    expect(mockRouter.push).toHaveBeenCalledWith('/animals/new?from=alert');
  });

  it('after saving the animal it goes back to the alert with the new animal preselected', async () => {
    mockParams = { from: 'alert' };
    await render(<NewAnimalScreen />, { wrapper });

    await fireEvent.press(screen.getByText('save-animal'));
    await waitFor(() =>
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/alerts/new?animalId=${ANIMAL}`),
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('a normal "new animal" still opens the animal profile', async () => {
    await render(<NewAnimalScreen />, { wrapper });

    await fireEvent.press(screen.getByText('save-animal'));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith(`/animals/${ANIMAL}`));
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it('the alert form waits for the new animal instead of flashing the empty state', async () => {
    mockParams = { animalId: ANIMAL };
    client.setQueryData(['animals', 'mine'], []);
    api.listMine.mockResolvedValue([{ id: ANIMAL }] as Awaited<ReturnType<typeof api.listMine>>);
    await render(<NewAlertScreen />, { wrapper });

    expect(screen.queryByText('Adicionar animal')).toBeNull();
    expect(await screen.findByText(`alert-form:${ANIMAL}`)).toBeTruthy();
  });
});
