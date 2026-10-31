import { type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import type { PropsWithChildren } from 'react';
import { Linking } from 'react-native';
import { meApi } from '@/api/auth';
import { alertsApi } from '@/api/alerts';
import { healthApi } from '@/api/health';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import UpcomingCareScreen from '../../../app/health/upcoming';
import { day, page, upcomingItem } from './test-fixtures';
import { UpcomingCareCard } from './UpcomingCareCard';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/health', () => ({ healthApi: { upcoming: jest.fn(), get: jest.fn() } }));
jest.mock('@/api/alerts', () => ({ alertsApi: { mine: jest.fn() } }));
jest.mock('@/api/auth', () => ({
  ...jest.requireActual('@/api/auth'),
  meApi: { get: jest.fn(), update: jest.fn() },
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
const ME = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', healthReminders: true } as PrivateUser;
const MIA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const id = (n: number) => `5b9c1c2e-3a4f-4b8e-9c1d-0000000002${String(n).padStart(2, '0')}`;

const items = [
  upcomingItem({ id: id(1), title: 'Milbemax', type: 'DEWORMING_INTERNAL', nextDueAt: day(-10) }),
  upcomingItem({ id: id(2), title: 'Raiva', nextDueAt: day(0) }),
  upcomingItem(
    {
      id: id(3),
      title: 'Pipeta',
      type: 'DEWORMING_EXTERNAL',
      nextDueAt: day(5),
      animalId: MIA,
      animal: { id: MIA, name: 'Mia', species: 'CAT', photo: null },
    },
    'Mia',
  ),
  upcomingItem({ id: id(4), title: 'Polivalente', nextDueAt: day(215) }),
];

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: ME,
  });
  (meApi.get as jest.Mock).mockResolvedValue(ME);
  (alertsApi.mine as jest.Mock).mockResolvedValue(page([]));
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  });
});

describe('"Próximos cuidados"', () => {
  it('groups every animal: overdue (in words and colour), today, next 30 days, later', async () => {
    api.upcoming.mockResolvedValue(page(items));
    await render(<UpcomingCareScreen />, { wrapper });
    await screen.findByText('Milbemax');
    const list = screen.getByTestId('health-upcoming');

    const groups = ['Em atraso', 'Hoje', 'Próximos 30 dias', 'Mais tarde'];
    for (const g of groups) expect(within(list).getByRole('header', { name: g })).toBeTruthy();
    const overdue = screen.getByTestId(`health-upcoming-${id(1)}`);
    expect(within(overdue).getByText('Em atraso há 10 dias')).toBeTruthy();
    expect(within(overdue).getByText('Bolinhas')).toBeTruthy();
    expect(within(screen.getByTestId(`health-upcoming-${id(3)}`)).getByText('Mia')).toBeTruthy();
    expect(api.upcoming).toHaveBeenCalledWith({ animalId: undefined, cursor: undefined });
  });

  it('a lost animal (ACTIVE alert): its rows say reminders are paused (final review FDES-01)', async () => {
    api.upcoming.mockResolvedValue(page(items));
    (alertsApi.mine as jest.Mock).mockResolvedValue(
      page([{ id: 'a1', status: 'ACTIVE', animal: { id: items[0]!.animalId } }]),
    );
    await render(<UpcomingCareScreen />, { wrapper });
    expect(await screen.findByTestId(`health-upcoming-paused-${id(1)}`)).toHaveTextContent(
      /Lembretes em pausa: alerta de desaparecimento ativo/,
    );
    expect(alertsApi.mine).toHaveBeenCalledWith({ status: 'ACTIVE' });
    // Mia has no alert.
    expect(screen.queryByTestId(`health-upcoming-paused-${id(3)}`)).toBeNull();
  });

  it('a row opens the entry; "Registar como feito" opens the prefilled form of its animal', async () => {
    api.upcoming.mockResolvedValue(page(items));
    await render(<UpcomingCareScreen />, { wrapper });
    await fireEvent.press(await screen.findByText('Pipeta'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/animals/[id]/health/[entryId]',
      params: { id: MIA, entryId: id(3) },
    });
    await fireEvent.press(screen.getByTestId(`health-done-${id(3)}`));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/animals/[id]/health/new',
      params: { id: MIA, from: id(3) },
    });
  });

  it('the reminders switch sends PATCH /me', async () => {
    api.upcoming.mockResolvedValue(page(items));
    (meApi.update as jest.Mock).mockResolvedValue({ ...ME, healthReminders: false });
    await render(<UpcomingCareScreen />, { wrapper });
    const toggle = await screen.findByTestId('health-reminders-toggle');
    expect(toggle.props.value).toBe(true);
    expect(screen.getByText('Por volta das 9h, uma semana antes e no próprio dia.')).toBeTruthy();
    expect(screen.queryByTestId('health-reminders-push-off')).toBeNull();
    await fireEvent(toggle, 'valueChange', false);
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ healthReminders: false }));
    await waitFor(() =>
      expect(screen.getByTestId('health-reminders-toggle').props.value).toBe(false),
    );
  });

  it("on, but the phone's notifications are off: says the pushes won't come, and how", async () => {
    api.upcoming.mockResolvedValue(page(items));
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await render(<UpcomingCareScreen />, { wrapper });
    expect(await screen.findByTestId('health-reminders-push-off')).toBeTruthy();
    expect(
      screen.getByText(
        'As notificações estão desligadas neste telemóvel: os lembretes só aparecem nas notificações da app.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('Abrir definições'));
    expect(openSettings).toHaveBeenCalled();
  });

  it('a failed switch says so and goes back', async () => {
    api.upcoming.mockResolvedValue(page(items));
    (meApi.update as jest.Mock).mockRejectedValue(new Error('offline'));
    await render(<UpcomingCareScreen />, { wrapper });
    await fireEvent(await screen.findByTestId('health-reminders-toggle'), 'valueChange', false);
    expect(
      await screen.findByText('Não foi possível mudar os lembretes. Tenta outra vez.'),
    ).toBeTruthy();
    expect(screen.getByTestId('health-reminders-toggle').props.value).toBe(true);
  });

  it('empty: explains when items appear', async () => {
    api.upcoming.mockResolvedValue(page([]));
    await render(<UpcomingCareScreen />, { wrapper });
    expect(await screen.findByText('Nada marcado')).toBeTruthy();
    expect(
      screen.getByText(
        'Quando registares uma vacina ou desparasitação com próxima data, aparece aqui.',
      ),
    ).toBeTruthy();
    // The switch stays reachable with nothing listed.
    expect(screen.getByTestId('health-reminders-toggle')).toBeTruthy();
  });

  it('loading, then an error with a retry', async () => {
    let fail!: (e: Error) => void;
    api.upcoming.mockReturnValueOnce(new Promise((_r, reject) => (fail = reject)));
    await render(<UpcomingCareScreen />, { wrapper });
    expect(screen.getByLabelText('A carregar…')).toBeTruthy();
    fail(new Error('boom'));
    expect(await screen.findByText('Não foi possível carregar os próximos cuidados.')).toBeTruthy();
    api.upcoming.mockResolvedValue(page(items));
    await fireEvent.press(screen.getByText('Tentar outra vez'));
    expect(await screen.findByText('Milbemax')).toBeTruthy();
  });

  it('"Carregar mais" when there is a next page', async () => {
    api.upcoming
      .mockResolvedValueOnce(page(items.slice(0, 2), 'c1'))
      .mockResolvedValueOnce(page(items.slice(2)));
    await render(<UpcomingCareScreen />, { wrapper });
    await fireEvent.press(await screen.findByTestId('health-upcoming-load-more'));
    expect(await screen.findByText('Polivalente')).toBeTruthy();
    expect(api.upcoming).toHaveBeenLastCalledWith({ animalId: undefined, cursor: 'c1' });
  });
});

describe('UpcomingCareCard (profile)', () => {
  it('up to 3 items due within 30 days, and "Ver todos"', async () => {
    const soon = [
      ...items.slice(0, 3),
      upcomingItem({ id: id(5), title: 'Leptospirose', nextDueAt: day(20) }),
    ];
    api.upcoming.mockResolvedValue(page([...soon, items[3]!]));
    await render(<UpcomingCareCard />, { wrapper });
    const card = await screen.findByTestId('profile-upcoming-care');
    expect(within(card).getByText('Milbemax')).toBeTruthy();
    expect(within(card).getByText('Pipeta')).toBeTruthy();
    expect(within(card).queryByText('Leptospirose')).toBeNull();
    expect(within(card).queryByText('Polivalente')).toBeNull();
    await fireEvent.press(within(card).getByText('Ver todos'));
    expect(mockPush).toHaveBeenCalledWith('/health/upcoming');
  });

  it('hidden when nothing is due within 30 days (or while loading)', async () => {
    api.upcoming.mockResolvedValue(page([items[3]!]));
    await render(<UpcomingCareCard />, { wrapper });
    await waitFor(() => expect(api.upcoming).toHaveBeenCalled());
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByTestId('profile-upcoming-care')).toBeNull();
  });
});
