import { type Notification, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { ApiClientError } from '@/api/client';
import { notificationsApi } from '@/api/notifications';
import { useSession } from '@/auth/session-store';
import { notificationKeys } from './keys';
import {
  type NotificationPages,
  type UnreadCount,
  useMarkRead,
  useNotifications,
  useUnreadCount,
} from './queries';

jest.mock('@/api/notifications', () => ({
  notificationsApi: { list: jest.fn(), markRead: jest.fn(), unreadCount: jest.fn() },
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

const api = notificationsApi as jest.Mocked<typeof notificationsApi>;

const notification = (n: number, readAt: string | null = null): Notification => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  type: 'SIGHTING',
  payload: { alertId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f', animalName: 'Bolinhas' },
  readAt,
  createdAt: `2026-09-26T10:0${n}:00.000Z`,
});
const a = notification(1);
const b = notification(2);
const c = notification(3, '2026-09-26T11:00:00.000Z');
const d = notification(4);

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const seed = () => {
  client.setQueryData<NotificationPages>(notificationKeys.list(), {
    pages: [
      { items: [a, b], nextCursor: 'n1', unreadCount: 3 },
      { items: [c, d], nextCursor: null, unreadCount: 3 },
    ],
    pageParams: [undefined, 'n1'],
  });
  client.setQueryData<UnreadCount>(notificationKeys.unread(), { unreadCount: 3 });
};
const items = () =>
  client.getQueryData<NotificationPages>(notificationKeys.list())!.pages.flatMap((p) => p.items);
const unread = () => client.getQueryData<UnreadCount>(notificationKeys.unread())?.unreadCount;

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } },
  });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d' } as PrivateUser,
  });
});

describe('useNotifications', () => {
  it('pages by cursor and keeps the badge in sync with the first page', async () => {
    api.list
      .mockResolvedValueOnce({ items: [a, b], nextCursor: 'n1', unreadCount: 5 })
      .mockResolvedValueOnce({ items: [c], nextCursor: null, unreadCount: 5 });
    const { result } = await renderHook(() => useNotifications(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.list).toHaveBeenCalledWith(undefined);
    expect(unread()).toBe(5);

    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(api.list).toHaveBeenLastCalledWith('n1');
  });

  it('does not fetch when signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    const { result } = await renderHook(() => useNotifications(), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(api.list).not.toHaveBeenCalled();
  });
});

describe('useUnreadCount', () => {
  it('polls every 60 s in the foreground only', async () => {
    api.unreadCount.mockResolvedValue({ unreadCount: 2 });
    const { result, unmount } = await renderHook(() => useUnreadCount(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ unreadCount: 2 }));
    expect(
      client.getQueryCache().find({ queryKey: notificationKeys.unread() })?.options,
    ).toMatchObject({ refetchInterval: 60_000, refetchIntervalInBackground: false });
    // Stops the 60 s interval so Jest can exit.
    await unmount();
  });

  it('does not poll when signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    const { result } = await renderHook(() => useUnreadCount(), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(api.unreadCount).not.toHaveBeenCalled();
  });
});

describe('useMarkRead', () => {
  it('marks one notification read across pages and decrements the badge at once', async () => {
    seed();
    let resolve: (v: UnreadCount) => void = () => {};
    api.markRead.mockImplementation(() => new Promise((r) => (resolve = r)));
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useMarkRead(), { wrapper });

    await act(async () => {
      result.current.mutate([d.id]);
    });
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith([d.id]));

    const optimistic = items();
    expect(optimistic.find((n) => n.id === d.id)?.readAt).toEqual(expect.any(String));
    expect(optimistic.find((n) => n.id === a.id)?.readAt).toBeNull();
    expect(optimistic.find((n) => n.id === c.id)?.readAt).toBe(c.readAt);
    expect(unread()).toBe(2);

    await act(async () => {
      resolve({ unreadCount: 2 });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.list() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.unread() });
  });

  it('does not decrement for a notification that was already read', async () => {
    seed();
    api.markRead.mockResolvedValue({ unreadCount: 3 });
    const { result } = await renderHook(() => useMarkRead(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync([c.id]);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(unread()).toBe(3);
  });

  it('marks everything read and zeroes the badge without ids', async () => {
    seed();
    api.markRead.mockResolvedValue({ unreadCount: 0 });
    const { result } = await renderHook(() => useMarkRead(), { wrapper });

    await act(async () => {
      result.current.mutate(undefined);
    });
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith(undefined));
    expect(items().every((n) => n.readAt !== null)).toBe(true);
    expect(unread()).toBe(0);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('rolls the list and the badge back when the request fails', async () => {
    seed();
    api.markRead.mockRejectedValue(
      new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' }),
    );
    const { result } = await renderHook(() => useMarkRead(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(undefined).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(
      items()
        .filter((n) => n.readAt === null)
        .map((n) => n.id),
    ).toEqual([a.id, b.id, d.id]);
    expect(unread()).toBe(3);
  });
});
