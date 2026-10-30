import { type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { type Animal, animalsApi } from '@/api/animals';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import AnimalDetailScreen from '../../../app/animals/[id]/index';
import { ANIMAL_ID } from './test-fixtures';

const OWNER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const OTHER = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const mockSetParams = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    setParams: mockSetParams,
  }),
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));
jest.mock('@/api/animals', () => ({ animalsApi: { get: jest.fn(), posts: jest.fn() } }));
jest.mock('@/api/auth', () => ({
  ...jest.requireActual('@/api/auth'),
  meApi: { get: jest.fn() },
}));
jest.mock('@/features/qr/queries', () => ({ useQrInfo: () => ({ data: undefined }) }));
jest.mock('./HealthTab', () => ({
  HealthTab: ({ animal }: { animal: { name: string } }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text testID="health-tab">{`Saúde de ${animal.name}`}</Text>;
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
const animal: Animal = {
  id: ANIMAL_ID,
  name: 'Bolinhas',
  species: 'DOG',
  breed: null,
  sex: 'MALE',
  birthDate: null,
  birthPrecision: null,
  size: 'SMALL',
  colors: ['BLACK'],
  distinctiveMarks: null,
  neutered: null,
  publicSlug: 'bolinhas-xy',
  photos: [],
  owner: {
    id: OWNER,
    displayName: 'Ana',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    org: null,
  },
  followersCount: 3,
  postsCount: 0,
  followedByMe: false,
  activeAlert: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const asOwner = { ...animal, microchip: null, qrToken: 'tk' };

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function signIn(id: string) {
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id } as PrivateUser,
  });
  (meApi.get as jest.Mock).mockResolvedValue({ id });
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: ANIMAL_ID };
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  api.posts.mockResolvedValue({ items: [], nextCursor: null });
});

describe('"Perfil | Saúde" on the animal screen', () => {
  it('the owner sees the tabs, on "Perfil" by default', async () => {
    signIn(OWNER);
    api.get.mockResolvedValue(asOwner);
    await render(<AnimalDetailScreen />, { wrapper });
    const tabs = await screen.findByLabelText('Secções do perfil de Bolinhas');
    expect(tabs.props.accessibilityRole).toBe('tablist');
    expect(screen.getByTestId('animal-tab-profile').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('animal-qr-entry')).toBeTruthy();
    expect(screen.queryByTestId('health-tab')).toBeNull();
  });

  it('?tab=health opens "Saúde" in place of the profile sections', async () => {
    signIn(OWNER);
    mockParams = { id: ANIMAL_ID, tab: 'health' };
    api.get.mockResolvedValue(asOwner);
    await render(<AnimalDetailScreen />, { wrapper });
    expect(await screen.findByTestId('health-tab')).toBeTruthy();
    expect(screen.getByTestId('animal-tab-health').props.accessibilityState.selected).toBe(true);
    expect(screen.queryByTestId('animal-qr-entry')).toBeNull();
    expect(screen.queryByText('Publicações')).toBeNull();
  });

  it('switching tabs goes through the URL (setParams)', async () => {
    signIn(OWNER);
    api.get.mockResolvedValue(asOwner);
    await render(<AnimalDetailScreen />, { wrapper });
    await fireEvent.press(await screen.findByTestId('animal-tab-health'));
    expect(mockSetParams).toHaveBeenCalledWith({ tab: 'health' });
    await fireEvent.press(screen.getByTestId('animal-tab-profile'));
    expect(mockSetParams).toHaveBeenLastCalledWith({ tab: undefined });
  });

  it('anyone else: no tabs, and ?tab=health is ignored', async () => {
    signIn(OTHER);
    mockParams = { id: ANIMAL_ID, tab: 'health' };
    api.get.mockResolvedValue(animal);
    await render(<AnimalDetailScreen />, { wrapper });
    expect(await screen.findByText('Bolinhas')).toBeTruthy();
    expect(screen.queryByTestId('animal-tab-health')).toBeNull();
    expect(screen.queryByTestId('health-tab')).toBeNull();
  });
});
