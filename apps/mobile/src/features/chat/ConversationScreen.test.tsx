import { type Conversation, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { Linking } from 'react-native';
import { chatApi } from '@/api/chat';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { askForPushAt } from '@/notifications/push-prompt';
import ConversationScreen from '../../../app/chat/[id]';

const CONV = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
const ME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b' }),
  useIsFocused: () => false,
  Stack: { Screen: () => null },
}));
jest.mock('@/api/chat', () => ({
  chatApi: { get: jest.fn(), messages: jest.fn(), send: jest.fn(), setSharing: jest.fn() },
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

const api = chatApi as jest.Mocked<typeof chatApi>;

const conversation = (suspended: boolean): Conversation => ({
  id: CONV,
  contextType: 'ALERT',
  contextId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  contextTitle: 'Bolinhas',
  contextThumb: null,
  other: {
    id: OTHER,
    displayName: 'Rui',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    org: null,
    suspended,
  },
  otherContacts: { phone: null, email: null },
  mySharing: { phone: false, email: false },
  lastMessage: null,
  unreadCount: 0,
  lastMessageAt: null,
  createdAt: '2026-10-28T10:00:00.000Z',
});

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  // The conversation polls: fake timers keep its interval out of the real clock.
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: ME } as PrivateUser,
  });
  api.messages.mockResolvedValue({ items: [], nextCursor: null });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ConversationScreen', () => {
  it('a suspended counterpart: fixed warning and no composer', async () => {
    api.get.mockResolvedValue(conversation(true));
    await render(<ConversationScreen />, { wrapper });

    expect(
      await screen.findByText('Esta conta foi suspensa — não partilhes dados nem pagamentos.'),
    ).toBeTruthy();
    expect(screen.getByText('Já não é possível enviar mensagens a esta conta.')).toBeTruthy();
    expect(screen.queryByLabelText('Enviar mensagem')).toBeNull();
  });

  it('an active counterpart: the composer, no warning', async () => {
    api.get.mockResolvedValue(conversation(false));
    await render(<ConversationScreen />, { wrapper });

    expect(await screen.findByLabelText('Enviar mensagem')).toBeTruthy();
    expect(screen.queryByTestId('chat-suspended')).toBeNull();
  });

  it('after a message is sent, offers push (so the reply is not missed)', async () => {
    api.get.mockResolvedValue(conversation(false));
    api.send.mockResolvedValue({} as never);
    await render(<ConversationScreen />, { wrapper });

    await fireEvent.changeText(await screen.findByLabelText('Escreve uma mensagem…'), 'Olá');
    await fireEvent.press(screen.getByLabelText('Enviar mensagem'));
    await waitFor(() => expect(askForPushAt).toHaveBeenCalledWith('chatMessage'));
  });

  it("shows the counterpart's shared contacts at the top with call and email actions", async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    api.get.mockResolvedValue({
      ...conversation(false),
      otherContacts: { phone: '912345678', email: 'rui@example.com' },
    });
    await render(<ConversationScreen />, { wrapper });

    expect(await screen.findByText('Rui partilhou contactos contigo')).toBeTruthy();
    expect(screen.getByText('Telefone: 912 345 678')).toBeTruthy();
    expect(screen.getByText('Email: rui@example.com')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Ligar para 912 345 678'));
    expect(openURL).toHaveBeenCalledWith('tel:912345678');
    await fireEvent.press(screen.getByLabelText('Enviar email para rui@example.com'));
    expect(openURL).toHaveBeenCalledWith('mailto:rui@example.com');
  });

  it('shows only the phone row when only the phone is shared', async () => {
    api.get.mockResolvedValue({
      ...conversation(false),
      otherContacts: { phone: '912345678', email: null },
    });
    await render(<ConversationScreen />, { wrapper });

    expect(await screen.findByTestId('chat-shared-contacts')).toBeTruthy();
    expect(screen.getByLabelText('Ligar para 912 345 678')).toBeTruthy();
    expect(screen.queryByText(/^Email:/)).toBeNull();
  });

  it('no contact card when nothing is shared', async () => {
    api.get.mockResolvedValue(conversation(false));
    await render(<ConversationScreen />, { wrapper });

    expect(await screen.findByLabelText('Enviar mensagem')).toBeTruthy();
    expect(screen.queryByTestId('chat-shared-contacts')).toBeNull();
  });

  it('no contact card for a suspended counterpart (often a scam)', async () => {
    api.get.mockResolvedValue({
      ...conversation(true),
      otherContacts: { phone: '912345678', email: null },
    });
    await render(<ConversationScreen />, { wrapper });

    expect(await screen.findByTestId('chat-suspended')).toBeTruthy();
    expect(screen.queryByTestId('chat-shared-contacts')).toBeNull();
  });
});
