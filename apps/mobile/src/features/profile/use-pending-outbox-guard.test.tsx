import type { PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { flushOutbox } from '@/offline/outbox-runner';
import { useOutbox } from '@/offline/outbox-store';
import { usePendingOutboxGuard } from './use-pending-outbox-guard';

jest.mock('@/offline/outbox-runner', () => ({ flushOutbox: jest.fn() }));
jest.mock('@/offline/outbox-photos', () => ({ dropPhotos: jest.fn(), stashPhotos: jest.fn() }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const flush = flushOutbox as jest.MockedFunction<typeof flushOutbox>;

const user: PrivateUser = {
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Carla',
  avatar: null,
  createdAt: '2026-09-25T00:00:00.000Z',
  email: 'carla@example.com',
  phone: null,
  locale: 'pt-PT',
  role: 'USER',
  accountType: 'PERSONAL',
  healthReminders: true,
  authMethods: ['PASSWORD'],
  org: null,
};

function enqueue(id: string) {
  useOutbox.getState().enqueue({
    id,
    kind: 'alert',
    userId: user.id,
    body: {
      animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
      lastSeenAt: '2026-10-26T10:00:00.000Z',
      lastSeenLocation: { lat: 41.15, lng: -8.61 },
    },
    photoUris: [],
  });
}

function Harness({ onProceed }: { onProceed: () => void }) {
  const { guard, sheet } = usePendingOutboxGuard();
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => guard(onProceed)}>
        <Text>Terminar sessão</Text>
      </Pressable>
      {sheet}
    </>
  );
}

async function renderHarness(onProceed: () => void) {
  const queryClient = new QueryClient();
  await render(
    <QueryClientProvider client={queryClient}>
      <Harness onProceed={onProceed} />
    </QueryClientProvider>,
  );
}

beforeAll(() => initI18n());

beforeEach(() => {
  jest.clearAllMocks();
  useOutbox.setState({ items: [] });
  useSession.setState({ status: 'signedIn', tokens: null, user });
});

describe('usePendingOutboxGuard', () => {
  it('goes straight on when nothing is waiting', async () => {
    const proceed = jest.fn();
    await renderHarness(proceed);
    await fireEvent.press(screen.getByText('Terminar sessão'));
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/envios? por fazer/)).toBeNull();
  });

  it('asks first when the outbox has pending entries, and cancel keeps everything', async () => {
    enqueue('k1');
    enqueue('k2');
    const proceed = jest.fn();
    await renderHarness(proceed);
    await fireEvent.press(screen.getByText('Terminar sessão'));

    expect(screen.getByText('Tens 2 envios por fazer')).toBeTruthy();
    await fireEvent.press(screen.getByText('Cancelar'));
    expect(proceed).not.toHaveBeenCalled();
    expect(useOutbox.getState().items).toHaveLength(2);
    expect(screen.queryByText('Tens 2 envios por fazer')).toBeNull();
  });

  it('"Sair e apagar" goes on with the session end', async () => {
    enqueue('k1');
    const proceed = jest.fn();
    await renderHarness(proceed);
    await fireEvent.press(screen.getByText('Terminar sessão'));
    expect(screen.getByText('Tens 1 envio por fazer')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Sair e apagar'));
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(flush).not.toHaveBeenCalled();
  });

  it('"Enviar primeiro" flushes and goes on once everything was sent', async () => {
    enqueue('k1');
    flush.mockImplementation(async () => {
      useOutbox.getState().remove('k1');
      return { sent: 1, failed: 0, offline: false };
    });
    const proceed = jest.fn();
    await renderHarness(proceed);
    await fireEvent.press(screen.getByText('Terminar sessão'));

    await fireEvent.press(screen.getByLabelText('Enviar primeiro'));
    expect(flush).toHaveBeenCalledTimes(1);
    expect(proceed).toHaveBeenCalledTimes(1);
  });

  it('"Enviar primeiro" never goes on while an entry is still being sent', async () => {
    enqueue('k1');
    useOutbox.getState().markSending('k1');
    // Another flush (OutboxBootstrap) is sending it: the item is still there afterwards.
    flush.mockResolvedValue({ sent: 0, failed: 0, offline: false });
    const proceed = jest.fn();
    await renderHarness(proceed);
    await fireEvent.press(screen.getByText('Terminar sessão'));

    await fireEvent.press(screen.getByLabelText('Enviar primeiro'));
    expect(proceed).not.toHaveBeenCalled();
    expect(useOutbox.getState().items).toHaveLength(1);
  });

  it('"Enviar primeiro" stays and explains when the entries could not be sent', async () => {
    enqueue('k1');
    flush.mockResolvedValue({ sent: 0, failed: 0, offline: true });
    const proceed = jest.fn();
    await renderHarness(proceed);
    await fireEvent.press(screen.getByText('Terminar sessão'));

    await fireEvent.press(screen.getByLabelText('Enviar primeiro'));
    expect(proceed).not.toHaveBeenCalled();
    expect(screen.getByText(/Ainda não foi possível enviar/)).toBeTruthy();
    expect(useOutbox.getState().items).toHaveLength(1);
  });
});
