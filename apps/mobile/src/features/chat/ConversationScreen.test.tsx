import { type Conversation, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { chatApi } from '@/api/chat';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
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
});
