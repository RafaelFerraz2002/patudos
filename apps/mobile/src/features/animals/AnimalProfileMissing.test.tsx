import { type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { type Animal, animalsApi } from '@/api/animals';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import AnimalDetailScreen from '../../../app/animals/[id]/index';
import { formatMissingSince } from './MissingBanner';

const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const OWNER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const ME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70' }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/animals', () => ({
  animalsApi: { get: jest.fn(), posts: jest.fn() },
}));
jest.mock('@/api/auth', () => ({
  ...jest.requireActual('@/api/auth'),
  meApi: { get: jest.fn() },
}));
jest.mock('@/features/qr/queries', () => ({ useQrInfo: () => ({ data: undefined }) }));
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
  followedByMe: true,
  activeAlert: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const activeAlert = {
  id: ALERT_ID,
  publicSlug: 'bolinhas-ab12',
  lastSeenAt: '2026-09-26T10:00:00.000Z',
};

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
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: ME } as PrivateUser,
  });
  (meApi.get as jest.Mock).mockResolvedValue({ id: ME });
  api.posts.mockResolvedValue({ items: [], nextCursor: null });
});

describe('animal profile of a lost animal', () => {
  it('a follower sees "Desaparecido desde …" and "Vi este animal" under the name', async () => {
    api.get.mockResolvedValue({ ...animal, activeAlert });
    await render(<AnimalDetailScreen />, { wrapper });

    expect(await screen.findByTestId('animal-missing-banner')).toBeTruthy();
    expect(
      screen.getByText(`Desde ${formatMissingSince(activeAlert.lastSeenAt, 'pt-PT')}`),
    ).toBeTruthy();
    expect(screen.getByText('Desaparecido')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('animal-missing-saw-it'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/alerts/[id]/sighting',
      params: { id: ALERT_ID },
    });
    await fireEvent.press(screen.getByTestId('animal-missing-open'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/alerts/[id]',
      params: { id: ALERT_ID },
    });
  });

  it('a female: "Desaparecida", "Se a vires", announced once with "Desde …" (DES-16)', async () => {
    api.get.mockResolvedValue({ ...animal, name: 'Mia', sex: 'FEMALE', activeAlert });
    await render(<AnimalDetailScreen />, { wrapper });

    const banner = await screen.findByTestId('animal-missing-banner');
    expect(within(banner).getByText('Desaparecida')).toBeTruthy();
    expect(within(banner).getByText('Se a vires, avisa o dono pelo alerta.')).toBeTruthy();
    expect(
      within(banner).getByLabelText(
        `Desaparecida, Desde ${formatMissingSince(activeAlert.lastSeenAt, 'pt-PT')}`,
      ),
    ).toBeTruthy();
  });

  it('not lost: no banner', async () => {
    api.get.mockResolvedValue(animal);
    await render(<AnimalDetailScreen />, { wrapper });

    expect(await screen.findByText('Bolinhas')).toBeTruthy();
    expect(screen.queryByTestId('animal-missing-banner')).toBeNull();
  });

  it('the owner gets the same banner (no "Vi este animal") instead of the old one at the bottom', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    (meApi.get as jest.Mock).mockResolvedValue({ id: OWNER });
    api.get.mockResolvedValue({ ...animal, activeAlert, microchip: null, qrToken: 'tk' });
    await render(<AnimalDetailScreen />, { wrapper });

    expect(await screen.findByTestId('animal-missing-banner')).toBeTruthy();
    expect(screen.queryByTestId('animal-missing-saw-it')).toBeNull();
    expect(screen.getByTestId('animal-missing-open')).toBeTruthy();
    // "Desapareceu?" only when it is not lost.
    expect(screen.queryByText('Desapareceu o meu animal')).toBeNull();
  });
});
