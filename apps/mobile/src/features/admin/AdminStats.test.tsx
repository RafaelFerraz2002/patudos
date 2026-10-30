import { addDaysIso, type AdminStats, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { adminApi } from '@/api/admin';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import AdminStatsScreen from '../../../app/admin/stats';
import { statsRange } from './stats-queries';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/admin', () => ({ adminApi: { stats: jest.fn() } }));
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
const user = (role: PrivateUser['role']): PrivateUser => ({
  id: '0f1e2d3c-4b5a-4968-8776-655443322110',
  displayName: 'Ana Silva',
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

const stats = (over: Partial<AdminStats['alerts']> = {}): AdminStats => ({
  range: { from: '2026-10-01', to: '2026-10-30', days: 30, timeZone: 'Europe/Lisbon' },
  generatedAt: '2026-10-30T10:00:00.000Z',
  alerts: {
    created: 12,
    found: 1,
    cancelled: 9,
    stillActive: 2,
    foundRate: 0.083,
    medianHoursToFound: 18.5,
    foundInRange: 1,
    notifiedMedian: 1,
    ...over,
  },
  sightings: { created: 12345, perAlertMean: 3.7, perAlertMedian: 0 },
  now: { activeAlerts: 2, activeAlertZones: 6 },
  users: { created: 9 },
  foundReports: { created: 16 },
  qrScans: { created: 12 },
});

const label = (testID: string) => screen.getByTestId(testID).props.accessibilityLabel as string;
const plain = (s: string) => s.replace(/[  ]/g, ' ');

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ status: 'signedIn', tokens: null, user: user('ADMIN') });
});

async function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <AdminStatsScreen />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('admin statistics screen', () => {
  it('shows a loading state while the numbers arrive', async () => {
    api.stats.mockReturnValue(new Promise(() => {}));
    await renderScreen();
    expect(screen.getByLabelText('A carregar…')).toBeTruthy();
  });

  it('formats the numbers in pt-PT', async () => {
    api.stats.mockResolvedValue(stats());
    await renderScreen();
    expect(await screen.findByTestId('stats-alerts-created')).toBeTruthy();
    expect(label('stats-alerts-created')).toBe('Alertas criados: 12');
    // The rate shows its base, so "8%" never reads as "the app reunites 8%" (DES-1).
    expect(label('stats-found-rate')).toBe('Encontrados (% dos criados): 8% (1 de 12)');
    expect(label('stats-median-hours')).toBe('Tempo mediano até ser encontrado: 18,5 h');
    expect(label('stats-sightings-mean')).toBe('Avistamentos por alerta, até hoje (média): 3,7');
    expect(label('stats-active-alerts')).toBe('Alertas ativos: 2');
    expect(label('stats-active-zones')).toBe('Zonas de alerta ativas: 6');
    expect(plain(label('stats-sightings-created'))).toBe('Avistamentos: 12 345');
    expect(label('stats-found-in-range')).toBe('Alertas fechados como encontrados: 1');
    expect(screen.getByText('De 01/10/2026 a 30/10/2026 (dias de Lisboa)')).toBeTruthy();
    expect(
      screen.getByText(
        'Contagens dos dados atuais: o que foi apagado (contas, animais) deixa de contar.',
      ),
    ).toBeTruthy();
    for (const section of [
      'Alertas criados no período',
      'Atividade no período',
      'Agora',
      'Outros',
    ]) {
      expect(screen.getByRole('header', { name: section })).toBeTruthy();
    }
    expect(screen.getByText(/Os ainda ativos contam como não encontrados/)).toBeTruthy();
    expect(screen.getByText(/em alertas criados em qualquer data/)).toBeTruthy();
  });

  it('long durations read in days', async () => {
    api.stats.mockResolvedValue(stats({ medianHoursToFound: 50 }));
    await renderScreen();
    await screen.findByTestId('stats-median-hours');
    expect(label('stats-median-hours')).toBe('Tempo mediano até ser encontrado: 2,1 dias');
  });

  it('no data: "—" read as "sem dados", never 0', async () => {
    api.stats.mockResolvedValue(
      stats({ created: 0, found: 0, foundRate: null, medianHoursToFound: null }),
    );
    await renderScreen();
    await screen.findByTestId('stats-found-rate');
    expect(label('stats-found-rate')).toBe('Encontrados (% dos criados): sem dados');
    expect(label('stats-median-hours')).toBe('Tempo mediano até ser encontrado: sem dados');
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByLabelText('sem dados').length).toBeGreaterThanOrEqual(2);
  });

  it('error, then "Tentar novamente" loads the numbers', async () => {
    api.stats.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(stats());
    await renderScreen();
    expect(await screen.findByText('Não foi possível carregar as estatísticas')).toBeTruthy();
    await fireEvent.press(screen.getByText('Tentar novamente'));
    expect(await screen.findByTestId('stats-alerts-created')).toBeTruthy();
    expect(api.stats).toHaveBeenCalledTimes(2);
  });

  it('a failed refresh keeps the numbers and says they may be stale', async () => {
    api.stats.mockResolvedValueOnce(stats()).mockRejectedValue(new Error('boom'));
    const client = await renderScreen();
    await screen.findByTestId('stats-alerts-created');
    // Same as a pull-to-refresh: refetch the query on screen.
    void client.refetchQueries();
    expect(
      await screen.findByText(
        'Não foi possível atualizar: estes números podem estar desatualizados.',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('stats-alerts-created')).toBeTruthy();
  });

  it('defaults to 30 days and switching to 7 days changes from/to', async () => {
    api.stats.mockResolvedValue(stats());
    await renderScreen();
    await screen.findByTestId('stats-alerts-created');
    const today = statsRange(30).to;
    expect(api.stats).toHaveBeenLastCalledWith({ from: addDaysIso(today, -29), to: today });
    expect(screen.getByTestId('stats-range-30').props.accessibilityState).toMatchObject({
      selected: true,
    });

    await fireEvent.press(screen.getByTestId('stats-range-7'));
    await waitFor(() =>
      expect(api.stats).toHaveBeenLastCalledWith({ from: addDaysIso(today, -6), to: today }),
    );
    await fireEvent.press(screen.getByTestId('stats-range-90'));
    await waitFor(() =>
      expect(api.stats).toHaveBeenLastCalledWith({ from: addDaysIso(today, -89), to: today }),
    );
  });

  it('not an admin: no access and no request', async () => {
    useSession.setState({ status: 'signedIn', tokens: null, user: user('USER') });
    await renderScreen();
    expect(screen.getByText('Área reservada')).toBeTruthy();
    expect(api.stats).not.toHaveBeenCalled();
  });
});
