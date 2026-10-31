import { type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import * as Notifications from 'expo-notifications';
import { meApi } from '@/api/auth';
import { healthApi } from '@/api/health';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { formatCalendarDate } from '@/lib/format';
import { HealthTab } from './HealthTab';
import { ANIMAL_ID, day, healthEntry, page, upcomingItem } from './test-fixtures';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
}));
jest.mock('@/api/health', () => ({
  healthApi: { list: jest.fn(), upcoming: jest.fn(), get: jest.fn() },
}));
jest.mock('@/api/auth', () => ({
  ...jest.requireActual('@/api/auth'),
  meApi: { get: jest.fn() },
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

const api = healthApi as jest.Mocked<typeof healthApi>;
const animal = { id: ANIMAL_ID, name: 'Bolinhas' };
const ME = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', healthReminders: true } as PrivateUser;
const date = (iso: string) => formatCalendarDate(iso, 'pt-PT');
const GRANTED = { granted: true, status: 'granted', canAskAgain: true };

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** History (any filter), weights (`types: ['WEIGHT'], limit: 2`) and upcoming answers. */
function answer({
  history = page([healthEntry()]),
  weights = page([] as ReturnType<typeof healthEntry>[]),
  upcoming = page([] as ReturnType<typeof upcomingItem>[]),
}: {
  history?: ReturnType<typeof page>;
  weights?: ReturnType<typeof page>;
  upcoming?: ReturnType<typeof page>;
} = {}) {
  api.list.mockImplementation(
    async (_id, params) => (params?.limit === 2 ? weights : history) as never,
  );
  api.upcoming.mockResolvedValue(upcoming as never);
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
    user: ME,
  });
  (meApi.get as jest.Mock).mockResolvedValue(ME);
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(GRANTED);
});

describe('HealthTab — history', () => {
  it('loading, then an error with "Tentar outra vez" that asks again', async () => {
    api.upcoming.mockResolvedValue(page([]));
    let fail!: (e: Error) => void;
    api.list.mockImplementation((_id, params) =>
      params?.limit === 2
        ? Promise.resolve(page([]))
        : new Promise((_r, reject) => (fail = reject)),
    );
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(screen.getByTestId('health-tab')).toBeTruthy();
    expect(screen.getByLabelText('A carregar…')).toBeTruthy();

    fail(new Error('boom'));
    expect(await screen.findByText('Não foi possível carregar o boletim de saúde.')).toBeTruthy();
    answer();
    await fireEvent.press(screen.getByText('Tentar outra vez'));
    expect(await screen.findByText('Raiva')).toBeTruthy();
  });

  it('a lost animal: says reminders are paused (final review FDES-01)', async () => {
    answer({ history: page([]) });
    await render(<HealthTab animal={animal} lost />, { wrapper });
    expect(await screen.findByTestId('health-paused-lost')).toBeTruthy();
    expect(
      screen.getByText(/Lembretes em pausa enquanto o alerta de desaparecimento de Bolinhas/),
    ).toBeTruthy();
  });

  it('not lost: no pause notice', async () => {
    answer({ history: page([]) });
    await render(<HealthTab animal={animal} />, { wrapper });
    await screen.findByText('Ainda sem registos');
    expect(screen.queryByTestId('health-paused-lost')).toBeNull();
  });

  it('empty: says why to fill it in', async () => {
    answer({ history: page([]) });
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(await screen.findByText('Ainda sem registos')).toBeTruthy();
    expect(
      screen.getByText('Regista vacinas, desparasitações e consultas e lembramos-te do próximo.'),
    ).toBeTruthy();
  });

  it('a filter with nothing in it: one short line, not "Ainda sem registos"', async () => {
    api.upcoming.mockResolvedValue(page([]));
    api.list.mockImplementation(async (_id, params) =>
      params?.types?.length ? page([]) : page([healthEntry({ type: 'MEDICATION', title: 'X' })]),
    );
    await render(<HealthTab animal={animal} />, { wrapper });
    await screen.findByText('X');
    await fireEvent.press(screen.getByTestId('health-filter-vaccines'));
    expect(await screen.findByText('Sem registos deste tipo.')).toBeTruthy();
    expect(screen.queryByText('Ainda sem registos')).toBeNull();
  });

  it('an overdue row says so to screen readers too', async () => {
    const milbemax = healthEntry({
      type: 'DEWORMING_INTERNAL',
      title: 'Milbemax',
      date: day(-100),
      nextDueAt: day(-10),
      pending: true,
    });
    answer({ history: page([milbemax]) });
    await render(<HealthTab animal={animal} />, { wrapper });
    const row = await screen.findByTestId(`health-entry-${milbemax.id}`);
    expect(row.props.accessibilityLabel).toBe(
      `Desparasitação interna: Milbemax, ${date(day(-100))}. Próximo: ${date(day(-10))}, Em atraso há 10 dias`,
    );
  });

  it('rows: title, type and date; "Próximo: …" only while pending; a weight in kg', async () => {
    const raiva = healthEntry({ date: day(-10), nextDueAt: day(355), pending: true });
    const old = healthEntry({ date: day(-375), nextDueAt: day(-10), pending: false });
    const weight = healthEntry({ type: 'WEIGHT', title: null, weightKg: 12.4, date: day(-3) });
    answer({ history: page([weight, raiva, old]) });
    await render(<HealthTab animal={animal} />, { wrapper });

    const row = await screen.findByTestId(`health-entry-${raiva.id}`);
    expect(within(row).getByText('Raiva')).toBeTruthy();
    expect(within(row).getByText(`Vacina · ${date(day(-10))}`)).toBeTruthy();
    expect(within(row).getByText(`Próximo: ${date(day(355))}`)).toBeTruthy();
    expect(row.props.accessibilityLabel).toBe(
      `Vacina: Raiva, ${date(day(-10))}. Próximo: ${date(day(355))}`,
    );
    expect(within(screen.getByTestId(`health-entry-${old.id}`)).queryByText(/Próximo/)).toBeNull();
    expect(
      within(screen.getByTestId(`health-entry-${weight.id}`)).getByText('12,4 kg'),
    ).toBeTruthy();

    await fireEvent.press(row);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/animals/[id]/health/[entryId]',
      params: { id: ANIMAL_ID, entryId: raiva.id },
    });
  });

  it('the type filter asks for those types (deworming = internal + external)', async () => {
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    await screen.findByText('Raiva');
    expect(api.list).toHaveBeenCalledWith(ANIMAL_ID, { types: [], cursor: undefined });

    await fireEvent.press(screen.getByTestId('health-filter-deworming'));
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith(ANIMAL_ID, {
        types: ['DEWORMING_INTERNAL', 'DEWORMING_EXTERNAL'],
        cursor: undefined,
      }),
    );
    expect(await screen.findByText('Raiva')).toBeTruthy();
    expect(screen.getByTestId('health-filter-deworming').props.accessibilityState.selected).toBe(
      true,
    );
  });

  it('"Carregar mais" fetches the next page', async () => {
    const first = healthEntry({ title: 'Raiva' });
    const second = healthEntry({ title: 'Polivalente' });
    api.upcoming.mockResolvedValue(page([]));
    api.list.mockImplementation(async (_id, params) => {
      if (params?.limit === 2) return page([]);
      return params?.cursor === 'c1' ? page([second]) : page([first], 'c1');
    });
    await render(<HealthTab animal={animal} />, { wrapper });
    await fireEvent.press(await screen.findByTestId('health-load-more'));
    expect(await screen.findByText('Polivalente')).toBeTruthy();
    expect(screen.queryByTestId('health-load-more')).toBeNull();
  });

  it('"Adicionar registo" opens the form', async () => {
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    await fireEvent.press(await screen.findByTestId('health-add'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/animals/[id]/health/new',
      params: { id: ANIMAL_ID },
    });
  });
});

describe('HealthTab — upcoming, weight and reminders', () => {
  it('no upcoming care: a short line, not a full-screen state', async () => {
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(await screen.findByText('Sem cuidados marcados')).toBeTruthy();
    expect(api.upcoming).toHaveBeenCalledWith({ animalId: ANIMAL_ID, cursor: undefined });
  });

  it('at most 5 upcoming rows, overdue said in words; "Registar como feito"', async () => {
    const items = [-3, 0, 1, 5, 40, 60].map((d, i) =>
      upcomingItem({ id: `5b9c1c2e-3a4f-4b8e-9c1d-00000000010${i}`, nextDueAt: day(d) }),
    );
    answer({ upcoming: page(items) });
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(await screen.findByText('Em atraso há 3 dias')).toBeTruthy();
    expect(screen.getByText('Hoje')).toBeTruthy();
    expect(screen.getByText('Amanhã')).toBeTruthy();
    expect(screen.queryByTestId(`health-upcoming-${items[5]!.id}`)).toBeNull();
    // The 6th is not lost: a link to the full list.
    await fireEvent.press(screen.getByTestId('health-upcoming-all'));
    expect(mockPush).toHaveBeenCalledWith('/health/upcoming');
    mockPush.mockClear();
    // The animal's own tab does not repeat its name on every row.
    expect(screen.queryByText('Bolinhas')).toBeNull();

    await fireEvent.press(screen.getByTestId(`health-done-${items[0]!.id}`));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/animals/[id]/health/new',
      params: { id: ANIMAL_ID, from: items[0]!.id },
    });
  });

  it('latest weight with its date, and the one before', async () => {
    answer({
      weights: page([
        healthEntry({ type: 'WEIGHT', title: null, weightKg: 12.4, date: day(-7) }),
        healthEntry({ type: 'WEIGHT', title: null, weightKg: 12.1, date: day(-90) }),
      ]),
    });
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(await screen.findByText(`12,4 kg · ${date(day(-7))}`)).toBeTruthy();
    expect(screen.getByText('Anterior: 12,1 kg')).toBeTruthy();
  });

  it('no weight: no weight block', async () => {
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    await screen.findByText('Raiva');
    expect(screen.queryByTestId('health-weight-latest')).toBeNull();
  });

  it('reminders on/off, with "Gerir" → Próximos cuidados', async () => {
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(await screen.findByText('Lembretes: ligados')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('health-reminders-manage'));
    expect(mockPush).toHaveBeenCalledWith('/health/upcoming');
  });

  it('no "Ver todos" when every upcoming item is shown', async () => {
    answer({ upcoming: page([upcomingItem()]) });
    await render(<HealthTab animal={animal} />, { wrapper });
    await screen.findByText('Amanhã');
    expect(screen.queryByTestId('health-upcoming-all')).toBeNull();
  });

  it("reminders on but the phone's notifications off: only in the app", async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(
      await screen.findByText('Lembretes: só na app (notificações desligadas no telemóvel)'),
    ).toBeTruthy();
  });

  it('reminders off', async () => {
    (meApi.get as jest.Mock).mockResolvedValue({ ...ME, healthReminders: false });
    answer();
    await render(<HealthTab animal={animal} />, { wrapper });
    expect(await screen.findByText('Lembretes: desligados')).toBeTruthy();
  });
});
