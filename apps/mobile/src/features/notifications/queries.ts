import { type Notification } from '@patudos/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { notificationsApi } from '@/api/notifications';
import { useSession } from '@/auth/session-store';
import { notificationKeys } from './keys';

type NotificationPage = Awaited<ReturnType<typeof notificationsApi.list>>;
export type NotificationPages = InfiniteData<NotificationPage>;
export interface UnreadCount {
  unreadCount: number;
}

/** The bell's badge refreshes every minute (paused in the background by focusManager). */
export const UNREAD_POLL_MS = 60_000;

/** My notifications, newest first. The first page also refreshes the unread count. */
export function useNotifications() {
  const queryClient = useQueryClient();
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useInfiniteQuery({
    queryKey: notificationKeys.list(),
    queryFn: async ({ pageParam }) => {
      const page = await notificationsApi.list(pageParam);
      if (!pageParam) {
        queryClient.setQueryData<UnreadCount>(notificationKeys.unread(), {
          unreadCount: page.unreadCount,
        });
      }
      return page;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: NotificationPage) => last.nextCursor ?? undefined,
    enabled: signedIn,
  });
}

export function flattenNotifications(data: NotificationPages | undefined): Notification[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

/** Unread badge count; polls only while signed in and the app is in the foreground. */
export function useUnreadCount() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: () => notificationsApi.unreadCount(),
    refetchInterval: signedIn ? UNREAD_POLL_MS : false,
    refetchIntervalInBackground: false,
    enabled: signedIn,
  });
}

/** Marks every cached notification in `ids` (all of them without `ids`) as read at `readAt`. */
export function markPagesRead(
  data: NotificationPages | undefined,
  ids: string[] | undefined,
  readAt: string,
): { data: NotificationPages | undefined; marked: number } {
  if (!data) return { data, marked: 0 };
  const wanted = ids ? new Set(ids) : null;
  let marked = 0;
  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.map((n) => {
      if (n.readAt || (wanted && !wanted.has(n.id))) return n;
      marked += 1;
      return { ...n, readAt };
    }),
  }));
  return { data: { ...data, pages }, marked };
}

interface MarkReadContext {
  list?: NotificationPages;
  unread?: UnreadCount;
}

/**
 * Marks notifications as read (all of them without ids). The list and the badge update at
 * once; both are rolled back on error and refetched afterwards.
 */
export function useMarkRead() {
  const queryClient = useQueryClient();
  const listKey = notificationKeys.list();
  const unreadKey = notificationKeys.unread();
  return useMutation<UnreadCount, unknown, string[] | undefined, MarkReadContext>({
    mutationFn: (ids) => notificationsApi.markRead(ids),
    onMutate: async (ids) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey }),
        queryClient.cancelQueries({ queryKey: unreadKey }),
      ]);
      const list = queryClient.getQueryData<NotificationPages>(listKey);
      const unread = queryClient.getQueryData<UnreadCount>(unreadKey);
      const patched = markPagesRead(list, ids, new Date().toISOString());
      if (patched.data) queryClient.setQueryData(listKey, patched.data);
      if (unread) {
        const unreadCount = ids ? Math.max(0, unread.unreadCount - patched.marked) : 0;
        queryClient.setQueryData<UnreadCount>(unreadKey, { unreadCount });
      }
      return { list, unread };
    },
    onSuccess: (result) => queryClient.setQueryData<UnreadCount>(unreadKey, result),
    onError: (_err, _ids, context) => {
      if (context?.list) queryClient.setQueryData(listKey, context.list);
      if (context?.unread) queryClient.setQueryData(unreadKey, context.unread);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: listKey });
      void queryClient.invalidateQueries({ queryKey: unreadKey });
    },
  });
}
