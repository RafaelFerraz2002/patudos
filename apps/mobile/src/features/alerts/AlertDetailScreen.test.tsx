import { type Alert, type PrivateUser, type Sighting } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { alertsApi } from '@/api/alerts';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { palettes } from '@/theme';
import AlertDetailScreen from '../../../app/alerts/[id]/index';
import { useHandledHaveIts } from './handled-have-it-store';

// Renders the whole alert screen: the first test also pays for loading it, which takes over
// the default 5 s on the CI runner.
jest.setTimeout(20_000);

const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const OWNER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const ME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

let mockParams: { id: string; focus?: string } = { id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f' };
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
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
  owner: {
    id: OWNER,
    displayName: 'Ana',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    org: null,
  },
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
  mockParams = { id: ALERT_ID };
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

  it('shows breed, sex and distinctive marks like the web page (DES-03)', async () => {
    api.get.mockResolvedValue({
      ...baseAlert,
      animal: {
        ...baseAlert.animal,
        breed: { id: 2, species: 'DOG', namePt: 'Cão de Água Português', nameEn: 'Water Dog' },
        colors: ['BLACK', 'WHITE'],
        distinctiveMarks: 'Mancha branca no peito em forma de coração',
      },
    });
    await render(<AlertDetailScreen />, { wrapper });

    expect(
      await screen.findByText('Cão · Cão de Água Português · Pequeno · Preto, Branco · Macho'),
    ).toBeTruthy();
    expect(screen.getByText('Sinais distintivos')).toBeTruthy();
    expect(screen.getByText('Mancha branca no peito em forma de coração')).toBeTruthy();
  });

  it('an unknown sex and no breed are left out of the attributes line', async () => {
    api.get.mockResolvedValue({ ...baseAlert, animal: { ...baseAlert.animal, sex: 'UNKNOWN' } });
    await render(<AlertDetailScreen />, { wrapper });
    expect(await screen.findByText('Cão · Pequeno · Preto')).toBeTruthy();
    expect(screen.queryByText('Sinais distintivos')).toBeNull();
  });

  it("copy in the animal's gender and the last-seen date once (DES-16)", async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get.mockResolvedValue({
      ...baseAlert,
      isMine: true,
      notifiedCount: 3,
      animal: { ...baseAlert.animal, name: 'Mia', sex: 'FEMALE' },
    });
    await render(<AlertDetailScreen />, { wrapper });

    expect(await screen.findByText('Desaparecida')).toBeTruthy();
    expect(screen.getByText('Já a encontrei')).toBeTruthy();
    expect(
      screen.getByText('Ainda ninguém a viu. Partilha o alerta para chegar a mais pessoas.'),
    ).toBeTruthy();
    // "há N … · dd/mm, hh:mm": relative and exact, never the day twice.
    expect(screen.getByText(/^(agora|há .+) · \d{2}\/\d{2}, \d{2}:\d{2}$/)).toBeTruthy();
  });

  it('owner: tells how many people nearby were notified', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get.mockResolvedValue({ ...baseAlert, isMine: true, notifiedCount: 3 });
    await render(<AlertDetailScreen />, { wrapper });

    expect(await screen.findByText('O alerta chegou à app de 3 pessoas perto')).toBeTruthy();
  });

  it('owner, while the count is pending: polls in the background without the pull spinner', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get
      .mockResolvedValueOnce({
        ...baseAlert,
        isMine: true,
        notifiedCount: null,
        createdAt: new Date().toISOString(),
      })
      // The poll stays in flight: a spinner tied to isRefetching would show now.
      .mockReturnValue(new Promise(() => {}));
    await render(<AlertDetailScreen />, { wrapper });
    await screen.findByTestId('alert-share-primary');

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2), { timeout: 5_000 });
    const scroll = screen.getByTestId('alert-detail-scroll');
    expect(scroll.props.refreshControl.props.refreshing).toBe(false);
  }, 10_000);

  it('owner, while the count is pending: keeps polling every 3 s until it arrives', async () => {
    jest.useFakeTimers();
    try {
      useSession.setState({ user: { id: OWNER } as PrivateUser });
      const pending = { ...baseAlert, isMine: true, notifiedCount: null };
      api.get
        .mockResolvedValueOnce({ ...pending, createdAt: new Date().toISOString() })
        .mockResolvedValueOnce({ ...pending, createdAt: new Date().toISOString() })
        .mockResolvedValue({ ...pending, notifiedCount: 4, createdAt: new Date().toISOString() });
      await render(<AlertDetailScreen />, { wrapper });
      await screen.findByTestId('alert-share-primary');

      for (let i = 0; i < 4; i++) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(3_000);
        });
      }
      expect(await screen.findByText('O alerta chegou à app de 4 pessoas perto')).toBeTruthy();
      // Stopped once the count arrived.
      expect(api.get).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('owner, count still missing 2 min after creation: no polling and no error', async () => {
    jest.useFakeTimers();
    try {
      useSession.setState({ user: { id: OWNER } as PrivateUser });
      api.get.mockResolvedValue({
        ...baseAlert,
        isMine: true,
        notifiedCount: null,
        createdAt: new Date(Date.now() - 3 * 60_000).toISOString(),
      });
      await render(<AlertDetailScreen />, { wrapper });
      await screen.findByTestId('alert-share-primary');

      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(api.get).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('alert-notified')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('owner, ACTIVE: "Partilhar" is the main action, "Já o encontrei" a secondary one', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get.mockResolvedValue({ ...baseAlert, isMine: true, notifiedCount: 3 });
    await render(<AlertDetailScreen />, { wrapper });

    expect(await screen.findByTestId('alert-share-primary')).toBeTruthy();
    expect(screen.getAllByText('Partilhar')).toHaveLength(1);
    expect(screen.getByTestId('alert-mark-found')).toBeTruthy();
    // DES-06: "Cancelar alerta" is destructive — red outline and text, never neutral.
    expect(screen.getByTestId('alert-cancel')).toHaveStyle({ borderColor: palettes.light.danger });
    // No HAVE_IT yet: no pinned card.
    expect(screen.queryByTestId('alert-have-it-card')).toBeNull();
  });

  it('owner, nobody notified: share and poster become the main actions', async () => {
    useSession.setState({ user: { id: OWNER } as PrivateUser });
    api.get.mockResolvedValue({ ...baseAlert, isMine: true, notifiedCount: 0 });
    await render(<AlertDetailScreen />, { wrapper });

    expect(
      await screen.findByText(
        'Ninguém perto tinha a zona de alertas ativa — partilha o alerta e imprime o cartaz',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('alert-share-primary')).toBeTruthy();
    // Not twice: the secondary share/poster row is gone.
    expect(screen.getAllByText('Partilhar')).toHaveLength(1);
    expect(screen.getAllByText('Cartaz para imprimir')).toHaveLength(1);
  });

  describe('owner with "Está comigo" sightings', () => {
    const sighting = (over: Partial<Sighting>): Sighting => ({
      id: '00000000-0000-4000-8000-000000000001',
      alertId: ALERT_ID,
      kind: 'SEEN',
      seenAt: '2026-10-28T11:00:00.000Z',
      location: { lat: 41.15, lng: -8.61 },
      approximate: false,
      locationProvided: true,
      note: null,
      photo: null,
      reporter: null,
      contactPhone: null,
      createdAt: '2026-10-28T11:00:00.000Z',
      ...over,
    });
    const seen = sighting({ note: 'Ia para o rio' });
    const olderHaveIt = sighting({
      id: '00000000-0000-4000-8000-000000000002',
      kind: 'HAVE_IT',
      note: 'Está comigo no café',
      contactPhone: '+351911000222',
      createdAt: '2026-10-28T11:30:00.000Z',
    });
    const haveIt = sighting({
      id: '00000000-0000-4000-8000-000000000003',
      kind: 'HAVE_IT',
      note: 'Está comigo em casa',
      contactPhone: '+351913000111',
      reporter: {
        id: ME,
        displayName: 'Rui',
        avatar: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        org: null,
      },
      seenAt: '2026-10-28T10:30:00.000Z',
      createdAt: '2026-10-28T12:00:00.000Z',
    });

    beforeEach(() => {
      useHandledHaveIts.setState({ ids: [] });
      useSession.setState({ user: { id: OWNER } as PrivateUser });
      api.get.mockResolvedValue({ ...baseAlert, isMine: true, notifiedCount: 3 });
      api.sightings.mockResolvedValue({ items: [olderHaveIt, seen, haveIt], nextCursor: null });
    });

    it('pins the newest one at the top with "Ligar" and "Enviar mensagem"', async () => {
      await render(<AlertDetailScreen />, { wrapper });

      const card = await screen.findByTestId('alert-have-it-card');
      expect(within(card).getByText('Alguém diz ter Bolinhas')).toBeTruthy();
      expect(within(card).getByText('Está comigo em casa')).toBeTruthy();
      expect(within(card).getByText('Ligar para +351 913 000 111')).toBeTruthy();
      expect(within(card).getByText('Enviar mensagem')).toBeTruthy();
      expect(within(card).getByText('Ver os 2 avisos na lista')).toBeTruthy();
    });

    it('"Já tratei" hides the card and shows the next untreated one; "Abrir no mapa" when located', async () => {
      await render(<AlertDetailScreen />, { wrapper });

      let card = await screen.findByTestId('alert-have-it-card');
      expect(within(card).getByText('Abrir no mapa')).toBeTruthy();
      await fireEvent.press(within(card).getByTestId('have-it-handled'));

      card = screen.getByTestId('alert-have-it-card');
      expect(within(card).getByText('Está comigo no café')).toBeTruthy();
      expect(useHandledHaveIts.getState().ids).toEqual([haveIt.id]);
      await fireEvent.press(within(card).getByTestId('have-it-handled'));
      expect(screen.queryByTestId('alert-have-it-card')).toBeNull();
      // The rows stay in the list.
      expect(screen.getAllByTestId('sighting-row-HAVE_IT')).toHaveLength(2);
    });

    it('no "Abrir no mapa" when the finder gave no location', async () => {
      api.sightings.mockResolvedValue({
        items: [{ ...haveIt, locationProvided: false }],
        nextCursor: null,
      });
      await render(<AlertDetailScreen />, { wrapper });
      const card = await screen.findByTestId('alert-have-it-card');
      expect(within(card).queryByText('Abrir no mapa')).toBeNull();
    });

    it('gives the HAVE_IT rows their own variant in the list', async () => {
      await render(<AlertDetailScreen />, { wrapper });

      await screen.findByTestId('alert-have-it-card');
      expect(screen.getAllByTestId('sighting-row-HAVE_IT')).toHaveLength(2);
      expect(screen.getAllByTestId('sighting-row-SEEN')).toHaveLength(1);
    });

    it('?focus=<sightingId> (from the push) outlines that sighting', async () => {
      mockParams = { id: ALERT_ID, focus: olderHaveIt.id };
      await render(<AlertDetailScreen />, { wrapper });

      await screen.findByTestId('alert-have-it-card');
      const selected = screen
        .getAllByTestId(/^sighting-row-/)
        .filter((row) => row.props.accessibilityState?.selected);
      expect(selected).toHaveLength(1);
      expect(within(selected[0]!).getByText('Está comigo no café')).toBeTruthy();
    });

    it('someone else never sees the card', async () => {
      useSession.setState({ user: { id: ME } as PrivateUser });
      api.get.mockResolvedValue(baseAlert);
      api.sightings.mockResolvedValue({ items: [seen], nextCursor: null });
      await render(<AlertDetailScreen />, { wrapper });

      expect(await screen.findByText('Vi este animal')).toBeTruthy();
      expect(screen.queryByTestId('alert-have-it-card')).toBeNull();
    });
  });
});
