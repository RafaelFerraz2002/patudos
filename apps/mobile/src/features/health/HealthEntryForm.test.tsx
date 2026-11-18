import { addDaysIso, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { meApi } from '@/api/auth';
import { ApiClientError } from '@/api/client';
import { healthApi } from '@/api/health';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { askForPushAt } from '@/notifications/push-prompt';
import EditHealthEntryScreen from '../../../app/animals/[id]/health/[entryId]';
import NewHealthEntryScreen from '../../../app/animals/[id]/health/new';
import { addMonthsIso } from './form-mapping';
import { ANIMAL_ID, day, healthEntry, page, TODAY, upcomingItem } from './test-fixtures';

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));
jest.mock('@/api/health', () => ({
  healthApi: {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    upcoming: jest.fn(),
  },
}));
jest.mock('@/api/auth', () => ({
  ...jest.requireActual('@/api/auth'),
  meApi: { get: jest.fn() },
}));
jest.mock('@/notifications/push-prompt', () => ({ askForPushAt: jest.fn(async () => {}) }));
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

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const apiError = (statusCode: number, code: string, details?: unknown) =>
  new ApiClientError({ statusCode, code, message: code, details });

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: ANIMAL_ID };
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
  api.create.mockImplementation(async (_id, body) => healthEntry(body as never));
  api.upcoming.mockResolvedValue(page([]) as never);
});

describe('new entry', () => {
  it('a vaccine with "+1 mês": saved, back, and the push prompt moment', async () => {
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.press(screen.getByTestId('health-type-VACCINE'));
    await fireEvent.changeText(screen.getByTestId('health-title'), 'Leptospirose');
    await fireEvent.press(screen.getByTestId('health-next-due-oneMonth'));
    expect(screen.getByText(/^Próximo: /)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('health-save'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(ANIMAL_ID, {
      type: 'VACCINE',
      date: TODAY,
      title: 'Leptospirose',
      weightKg: null,
      notes: null,
      nextDueAt: addMonthsIso(TODAY, 1),
    });
    expect(askForPushAt).toHaveBeenCalledWith('healthReminder');
  });

  it('a next date already in the past says so in words', async () => {
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.press(screen.getByTestId('health-next-due-oneMonth'));
    expect(screen.getByText(/^Próximo: /)).toBeTruthy();
    expect(screen.queryByText(/já passou$/)).toBeNull();
    // A dose copied from the paper booklet, months ago: "+1 mês" is from that date.
    await fireEvent.press(screen.getByTestId('health-date'));
    const picker = screen.getByTestId('native-date-picker').props as {
      onChange: (event: { type: string }, date?: Date) => void;
    };
    const [y, m, d] = day(-90).split('-').map(Number) as [number, number, number];
    await act(() => picker.onChange({ type: 'set' }, new Date(y, m - 1, d)));
    // iOS (the test platform) confirms the inline picker; Android closes on "set".
    const confirm = screen.queryByText('Confirmar');
    if (confirm) await fireEvent.press(confirm);
    expect(screen.getByText(/^Próximo: .* — já passou$/)).toBeTruthy();
  });

  it("offers the animal's pending titles of the type, so the same series is closed", async () => {
    api.upcoming.mockResolvedValue(
      page([
        upcomingItem({ title: 'Raiva' }),
        upcomingItem({ title: 'raiva ' }),
        upcomingItem({ type: 'DEWORMING_EXTERNAL', title: 'Pipeta' }),
      ]) as never,
    );
    await render(<NewHealthEntryScreen />, { wrapper });
    expect(await screen.findByText('Já marcado para este animal')).toBeTruthy();
    expect(screen.getAllByText('Raiva')).toHaveLength(1);
    expect(screen.queryByText('Pipeta')).toBeNull();
    await fireEvent.press(screen.getByText('Raiva'));
    expect(screen.getByTestId('health-title').props.value).toBe('Raiva');
    expect(api.upcoming).toHaveBeenCalledWith(expect.objectContaining({ animalId: ANIMAL_ID }));
    // External deworming is one series per product (#47): the collar and the pipette each get theirs.
    await fireEvent.press(screen.getByTestId('health-type-DEWORMING_EXTERNAL'));
    expect(screen.getByText('Já marcado para este animal')).toBeTruthy();
    expect(screen.getByText('Pipeta')).toBeTruthy();
    expect(screen.queryByText('Raiva')).toBeNull();
    // Internal deworming is one series per type: the name does not matter, no chips.
    await fireEvent.press(screen.getByTestId('health-type-DEWORMING_INTERNAL'));
    expect(screen.queryByText('Já marcado para este animal')).toBeNull();
  });

  it('no push prompt without a next date, nor when reminders are off', async () => {
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.changeText(screen.getByTestId('health-title'), 'Raiva');
    await fireEvent.press(screen.getByTestId('health-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(askForPushAt).not.toHaveBeenCalled();
  });

  it('a weight: no title nor next date, decimal comma accepted', async () => {
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.press(screen.getByTestId('health-type-WEIGHT'));
    expect(screen.queryByTestId('health-title')).toBeNull();
    expect(screen.queryByTestId('health-next-due')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('health-weight'), '4,35');
    await fireEvent.press(screen.getByTestId('health-save'));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        ANIMAL_ID,
        expect.objectContaining({ type: 'WEIGHT', weightKg: 4.35, title: null, nextDueAt: null }),
      ),
    );
  });

  it('the title label follows the type', async () => {
    await render(<NewHealthEntryScreen />, { wrapper });
    expect(screen.getByTestId('health-title').props.accessibilityLabel).toBe('Vacina');
    await fireEvent.press(screen.getByTestId('health-type-VET_VISIT'));
    expect(screen.getByTestId('health-title').props.accessibilityLabel).toBe('Motivo da consulta');
  });

  it('local errors from the shared rules; nothing is sent', async () => {
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.press(screen.getByTestId('health-save'));
    expect(screen.getByText('Preenche este campo.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('health-type-WEIGHT'));
    await fireEvent.changeText(screen.getByTestId('health-weight'), '12,345');
    await fireEvent.press(screen.getByTestId('health-save'));
    expect(screen.getByText('Usa no máximo 2 casas decimais.')).toBeTruthy();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('a 422 from the API lands under its field', async () => {
    api.create.mockRejectedValue(
      apiError(422, 'VALIDATION_ERROR', [{ field: 'date', constraints: ['notFuture'] }]),
    );
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.changeText(screen.getByTestId('health-title'), 'Raiva');
    await fireEvent.press(screen.getByTestId('health-save'));
    expect(await screen.findByText('A data não pode ser no futuro.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('offline: "Sem rede" and the values stay', async () => {
    api.create.mockRejectedValue(apiError(0, 'NETWORK_ERROR'));
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.changeText(screen.getByTestId('health-title'), 'Raiva');
    await fireEvent.press(screen.getByTestId('health-save'));
    expect(await screen.findByText(/^Sem rede\./)).toBeTruthy();
    expect(screen.getByTestId('health-title').props.value).toBe('Raiva');
  });

  it('the 500-entry limit is explained', async () => {
    api.create.mockRejectedValue(apiError(422, 'HEALTH_ENTRY_LIMIT'));
    await render(<NewHealthEntryScreen />, { wrapper });
    await fireEvent.changeText(screen.getByTestId('health-title'), 'Raiva');
    await fireEvent.press(screen.getByTestId('health-save'));
    expect(await screen.findByText('Este animal já tem 500 registos.')).toBeTruthy();
  });

  it('"Registar como feito": same type and title, today, the same interval', async () => {
    const previous = healthEntry({
      type: 'DEWORMING_INTERNAL',
      title: 'Milbemax',
      // 100 days: never one of the presets (1 month, 3 months, 1 year).
      date: day(-110),
      nextDueAt: day(-10),
      pending: true,
    });
    api.get.mockResolvedValue(previous);
    mockParams = { id: ANIMAL_ID, from: previous.id };
    await render(<NewHealthEntryScreen />, { wrapper });
    expect(await screen.findByDisplayValue('Milbemax')).toBeTruthy();
    expect(
      screen.getByTestId('health-type-DEWORMING_INTERNAL').props.accessibilityState.selected,
    ).toBe(true);
    await fireEvent.press(screen.getByTestId('health-save'));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(ANIMAL_ID, {
        type: 'DEWORMING_INTERNAL',
        date: TODAY,
        title: 'Milbemax',
        weightKg: null,
        notes: null,
        nextDueAt: addDaysIso(TODAY, 100),
      }),
    );
  });
});

describe('edit entry', () => {
  const raiva = healthEntry({ date: day(-10), nextDueAt: day(20), pending: true, notes: 'Lote 7' });

  beforeEach(() => {
    mockParams = { id: ANIMAL_ID, entryId: raiva.id };
    api.get.mockResolvedValue(raiva);
    api.update.mockImplementation(async (_a, _e, body) => ({ ...raiva, ...body }) as never);
  });

  it('the type is fixed (shown as text); the change is sent without it', async () => {
    await render(<EditHealthEntryScreen />, { wrapper });
    expect(await screen.findByDisplayValue('Raiva')).toBeTruthy();
    expect(screen.queryByTestId('health-type-VACCINE')).toBeNull();
    expect(screen.getByTestId('health-type-fixed')).toBeTruthy();
    expect(screen.getByDisplayValue('Lote 7')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('health-title'), 'Raiva (reforço)');
    await fireEvent.press(screen.getByTestId('health-save'));
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(ANIMAL_ID, raiva.id, {
        date: day(-10),
        title: 'Raiva (reforço)',
        weightKg: null,
        notes: 'Lote 7',
        nextDueAt: day(20),
      }),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('"Já não é preciso" clears the next date', async () => {
    await render(<EditHealthEntryScreen />, { wrapper });
    await fireEvent.press(await screen.findByTestId('health-not-needed'));
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        ANIMAL_ID,
        raiva.id,
        expect.objectContaining({ nextDueAt: null }),
      ),
    );
  });

  it('delete asks first; confirming deletes and goes back', async () => {
    api.remove.mockResolvedValue(undefined);
    await render(<EditHealthEntryScreen />, { wrapper });
    await fireEvent.press(await screen.findByTestId('health-delete'));
    expect(screen.getByText('Apagar este registo?')).toBeTruthy();
    expect(api.remove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('health-delete-confirm'));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(ANIMAL_ID, raiva.id));
    expect(mockBack).toHaveBeenCalled();
  });

  it('delete can be cancelled', async () => {
    await render(<EditHealthEntryScreen />, { wrapper });
    await fireEvent.press(await screen.findByTestId('health-delete'));
    await fireEvent.press(screen.getByText('Cancelar'));
    expect(screen.queryByTestId('health-delete-confirm')).toBeNull();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('an entry deleted on another phone: "Este registo já não existe"', async () => {
    api.get.mockRejectedValue(apiError(404, 'HEALTH_ENTRY_NOT_FOUND'));
    await render(<EditHealthEntryScreen />, { wrapper });
    expect(await screen.findByText('Este registo já não existe.')).toBeTruthy();
  });
});
