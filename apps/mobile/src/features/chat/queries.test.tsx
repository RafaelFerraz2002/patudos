import { type Conversation, type Message, type PrivateUser } from '@patudos/shared';
import { type InfiniteData, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { chatApi } from '@/api/chat';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { chatKeys } from './keys';
import {
  confirmMessage,
  useConversations,
  useMessages,
  useSendMessage,
  useSetSharing,
  useStartConversation,
} from './queries';

jest.mock('@/api/chat', () => ({
  chatApi: {
    start: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    messages: jest.fn(),
    send: jest.fn(),
    setSharing: jest.fn(),
  },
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

const ME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const CONV = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';

const message = (id: string, senderId: string, createdAt: string): Message => ({
  id,
  conversationId: CONV,
  senderId,
  body: `msg ${id}`,
  createdAt,
  readAt: null,
});
const older = message('6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c', OTHER, '2026-09-26T10:00:00.000Z');
const conversation: Conversation = {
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
    suspended: false,
  },
  otherContacts: { phone: null, email: null },
  mySharing: { phone: false, email: false },
  lastMessage: older,
  unreadCount: 0,
  lastMessageAt: older.createdAt,
  createdAt: '2026-09-26T09:00:00.000Z',
};

type MessagePages = InfiniteData<{ items: Message[]; nextCursor: string | null }>;

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: ME } as PrivateUser,
  });
});

const queryOptions = (queryKey: readonly unknown[]) =>
  client.getQueryCache().find({ queryKey })?.options as Record<string, unknown> | undefined;
const refetchInterval = (queryKey: readonly unknown[]) =>
  (client.getQueryCache().find({ queryKey })?.options as { refetchInterval?: unknown })
    ?.refetchInterval;

describe('useConversations', () => {
  it('pages with the cursor and polls every 8 s only while polling is on', async () => {
    api.list
      .mockResolvedValueOnce({ items: [conversation], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const { result, rerender } = await renderHook(
      ({ poll }: { poll: boolean }) => useConversations(poll),
      { wrapper, initialProps: { poll: true } },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.list).toHaveBeenCalledWith(undefined);
    expect(refetchInterval(chatKeys.list())).toBe(8000);
    expect(queryOptions(chatKeys.list())).toMatchObject({
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(api.list).toHaveBeenLastCalledWith('c1');

    await rerender({ poll: false });
    expect(refetchInterval(chatKeys.list())).toBe(false);
    await waitFor(() => expect(result.current.isFetching).toBe(false));
  });
});

describe('useMessages', () => {
  it('loads newest-first pages by cursor and polls every 4 s while focused', async () => {
    api.messages
      .mockResolvedValueOnce({ items: [older], nextCursor: 'm1' })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const { result } = await renderHook(() => useMessages(CONV, true), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.messages).toHaveBeenCalledWith(CONV, undefined);
    expect(refetchInterval(chatKeys.messages(CONV))).toBe(4000);
    expect(queryOptions(chatKeys.messages(CONV))).toMatchObject({
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(api.messages).toHaveBeenLastCalledWith(CONV, 'm1');
  });
});

describe('useSendMessage', () => {
  it('shows the message at once, then replaces it and refreshes the thread and the list', async () => {
    client.setQueryData<MessagePages>(chatKeys.messages(CONV), {
      pages: [{ items: [older], nextCursor: null }],
      pageParams: [undefined],
    });
    let resolveSend: (m: Message) => void = () => {};
    api.send.mockImplementation(() => new Promise<Message>((resolve) => (resolveSend = resolve)));
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useSendMessage(CONV), { wrapper });

    await act(async () => {
      result.current.mutate('Olá!');
    });
    await waitFor(() => expect(api.send).toHaveBeenCalledWith(CONV, { body: 'Olá!' }));

    const optimistic = client.getQueryData<MessagePages>(chatKeys.messages(CONV))!.pages[0]!.items;
    expect(optimistic).toHaveLength(2);
    expect(optimistic[0]).toMatchObject({ senderId: ME, body: 'Olá!', conversationId: CONV });
    expect(optimistic[0]!.id).toMatch(/^temp-/);
    expect(optimistic[1]).toEqual(older);

    const sent = message('7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', ME, '2026-09-26T11:00:00.000Z');
    await act(async () => {
      resolveSend({ ...sent, body: 'Olá!' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const settled = client.getQueryData<MessagePages>(chatKeys.messages(CONV))!.pages[0]!.items;
    expect(settled.map((m) => m.id)).toEqual([sent.id, older.id]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: chatKeys.messages(CONV) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: chatKeys.list() });
  });

  it('removes the optimistic message when sending fails', async () => {
    client.setQueryData<MessagePages>(chatKeys.messages(CONV), {
      pages: [{ items: [older], nextCursor: null }],
      pageParams: [undefined],
    });
    api.send.mockRejectedValue(
      new ApiClientError({ statusCode: 404, code: 'CONVERSATION_NOT_FOUND', message: '' }),
    );
    const { result } = await renderHook(() => useSendMessage(CONV), { wrapper });

    await act(async () => {
      await result.current.mutateAsync('Olá!').catch(() => undefined);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    const items = client.getQueryData<MessagePages>(chatKeys.messages(CONV))!.pages[0]!.items;
    expect(items).toEqual([older]);
  });
});

describe('confirmMessage', () => {
  const sent = message('7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', ME, '2026-09-26T11:00:00.000Z');
  const temp = { ...sent, id: 'temp-1' };

  it('swaps the optimistic copy in place', () => {
    expect(confirmMessage([temp, older], 'temp-1', sent)).toEqual([sent, older]);
  });

  it('inserts the confirmed message when a poll dropped the optimistic copy', () => {
    expect(confirmMessage([older], 'temp-1', sent)).toEqual([sent, older]);
  });

  it('never duplicates a message the poll already brought', () => {
    expect(confirmMessage([sent, older], 'temp-1', sent)).toEqual([sent, older]);
    expect(confirmMessage([temp, sent, older], 'temp-1', sent)).toEqual([sent, older]);
  });
});

describe('useSendMessage when a poll lands first', () => {
  it('keeps the sent message visible after a refetch replaced the page', async () => {
    client.setQueryData<MessagePages>(chatKeys.messages(CONV), {
      pages: [{ items: [older], nextCursor: null }],
      pageParams: [undefined],
    });
    const sent = message('7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', ME, '2026-09-26T11:00:00.000Z');
    api.send.mockImplementation(async () => {
      // A poll response without the new message arrives while the POST is in flight.
      client.setQueryData<MessagePages>(chatKeys.messages(CONV), {
        pages: [{ items: [older], nextCursor: null }],
        pageParams: [undefined],
      });
      return sent;
    });
    const { result } = await renderHook(() => useSendMessage(CONV), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(sent.body);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const items = client.getQueryData<MessagePages>(chatKeys.messages(CONV))!.pages[0]!.items;
    expect(items.map((m) => m.id)).toEqual([sent.id, older.id]);
  });
});

describe('useSetSharing', () => {
  it('flips my sharing flag in the detail cache and stores the server answer', async () => {
    client.setQueryData(chatKeys.detail(CONV), conversation);
    const updated = {
      ...conversation,
      mySharing: { phone: true, email: false },
    };
    api.setSharing.mockResolvedValue(updated);
    const { result } = await renderHook(() => useSetSharing(CONV), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ phone: true });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.setSharing).toHaveBeenCalledWith(CONV, { phone: true });
    expect(client.getQueryData(chatKeys.detail(CONV))).toEqual(updated);
  });

  it('restores the previous flags when the update fails', async () => {
    client.setQueryData(chatKeys.detail(CONV), conversation);
    api.setSharing.mockRejectedValue(new Error('boom'));
    const { result } = await renderHook(() => useSetSharing(CONV), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ email: true }).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(client.getQueryData<Conversation>(chatKeys.detail(CONV))?.mySharing).toEqual({
      phone: false,
      email: false,
    });
  });
});

describe('useStartConversation', () => {
  it('starts (or reuses) the conversation and seeds its detail', async () => {
    api.start.mockResolvedValue(conversation);
    const { result } = await renderHook(() => useStartConversation(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ contextType: 'FOUND_REPORT', contextId: CONV });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.start).toHaveBeenCalledWith({ contextType: 'FOUND_REPORT', contextId: CONV });
    expect(client.getQueryData(chatKeys.detail(CONV))).toEqual(conversation);
  });
});
