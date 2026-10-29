import { type Alert, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { alertsApi } from '@/api/alerts';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import AlertDetailScreen from '../../../app/alerts/[id]/index';

const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const OWNER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const ME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f' }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/alerts', () => ({
  alertsApi: { get: jest.fn(), sightings: jest.fn() },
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

const api = alertsApi as jest.Mocked<typeof alertsApi>;

const baseAlert: Alert = {
  id: ALERT_ID,
  publicSlug: 'bolinhas-ab12',
  status: 'ACTIVE',
  lastSeenAt: '2026-10-28T10:00:00.000Z',
  lastSeenLocation: { lat: 41.15, lng: -8.61 },
  description: null,
  rewardCents: 5000,
  animal: {
    id: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
    name: 'Bolinhas',
    species: 'DOG',
    breed: null,
    sex: 'MALE',
    size: 'SMALL',
    colors: ['BLACK'],
    distinctiveMarks: null,
    publicSlug: 'bolinhas-xy',
  },
  photos: [],
  owner: { id: OWNER, displayName: 'Ana', avatar: null, createdAt: '2026-01-01T00:00:00.000Z' },
  sightingsCount: 0,
  matchesCount: 0,
  notifiedCount: null,
  isMine: false,
  shareUrl: 'https://patudos.test/a/bolinhas-ab12',
  resolvedAt: null,
  createdAt: '2026-10-28T10:00:00.000Z',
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
  api.sightings.mockResolvedValue({ items: [], nextCursor: null });
});

describe('AlertDetailScreen', () => {
  it("someone else's FOUND alert: an 'Encontrado!' card, no actions, no trail or sightings", async () => {
    api.get.mockResolvedValue({
      ...baseAlert,
      status: 'FOUND',
      lastSeenLocation: null,
      rewardCents: null,
      resolvedAt: '2026-10-29T10:00:00.000Z',
    });
    await render(<AlertDetailScreen />, { wrapper });

    expect(await screen.findByText('Encontrado!')).toBeTruthy();
    expect(screen.getByText(/Bolinhas já voltou para casa/)).toBeTruthy();
    for (const absent of [
      'Vi este animal',
      'Falar com o dono',
      'Partilhar',
      'Percurso dos avistamentos',
      'Abrir no mapa',
    ])
      expect(screen.queryByText(absent)).toBeNull();
    expect(screen.queryByText(/Avistamentos \(/)).toBeNull();
    // Its sightings are not listed to others: never asked for.
    expect(api.sightings).not.toHaveBeenCalled();
  });

  it("someone else's ACTIVE alert: the helper actions and the trail", async () => {
    api.get.mockResolvedValue(baseAlert);
    await render(<AlertDetailScreen />, { wrapper });

    expect(await screen.findByText('Vi este animal')).toBeTruthy();
    expect(screen.getByText('Percurso dos avistamentos')).toBeTruthy();
    expect(screen.queryByText('Encontrado!')).toBeNull();
  });

  it('owner: tells how many people nearby were notified', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get.mockResolvedValue({ ...baseAlert, isMine: true, notifiedCount: 3 });
    await render(<AlertDetailScreen />, { wrapper });

    expect(await screen.findByText('Avisámos 3 pessoas perto')).toBeTruthy();
    expect(screen.queryByTestId('alert-share-primary')).toBeNull();
  });

  it('owner, nobody notified: share and poster become the main actions', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get.mockResolvedValue({ ...baseAlert, isMine: true, notifiedCount: 0 });
    await render(<AlertDetailScreen />, { wrapper });

    expect(
      await screen.findByText(
        'Ainda ninguém perto tem a zona de alertas ativa — partilha o alerta e imprime o cartaz',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('alert-share-primary')).toBeTruthy();
    // Not twice: the secondary share/poster row is gone.
    expect(screen.getAllByText('Partilhar')).toHaveLength(1);
    expect(screen.getAllByText('Cartaz para imprimir')).toHaveLength(1);
  });
});
