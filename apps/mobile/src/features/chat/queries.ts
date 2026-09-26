import {
  type Conversation,
  type CreateConversationBody,
  type Message,
  type UpdateSharingBody,
} from '@patudos/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { chatApi } from '@/api/chat';
import { useSession } from '@/auth/session-store';
import { uuid } from '@/lib/uuid';
import { chatKeys } from './keys';

type ConversationPage = Awaited<ReturnType<typeof chatApi.list>>;
type MessagePage = Awaited<ReturnType<typeof chatApi.messages>>;
export type ConversationPages = InfiniteData<ConversationPage>;
export type MessagePages = InfiniteData<MessagePage>;

/** Polling intervals (PLAN §1: chat is REST + polling + push, no WebSockets in the MVP). */
export const LIST_POLL_MS = 8_000;
export const MESSAGES_POLL_MS = 4_000;

/** My conversations, newest activity first. `poll` = the screen is focused. */
export function useConversations(poll: boolean) {
  const session = useSession((s) => s.status);
  return useInfiniteQuery({
    queryKey: chatKeys.list(),
    queryFn: ({ pageParam }) => chatApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: ConversationPage) => last.nextCursor ?? undefined,
    refetchInterval: poll ? LIST_POLL_MS : false,
    // Paused while the app is in the background (focusManager ← AppState, see focus-manager.ts).
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    enabled: session === 'signedIn',
  });
}

export function flattenConversations(data: ConversationPages | undefined): Conversation[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

/** One conversation; the row already in the list cache shows while it loads. */
export function useConversation(id: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: chatKeys.detail(id ?? ''),
    queryFn: () => chatApi.get(id as string),
    placeholderData: () =>
      flattenConversations(queryClient.getQueryData<ConversationPages>(chatKeys.list())).find(
        (c) => c.id === id,
      ),
    enabled: !!id,
  });
}

/**
 * Messages newest first (render with an inverted list). Fetching marks the counterpart's
 * messages as read. `poll` = the screen is focused.
 */
export function useMessages(id: string | undefined, poll: boolean) {
  return useInfiniteQuery({
    queryKey: chatKeys.messages(id ?? ''),
    queryFn: ({ pageParam }) => chatApi.messages(id as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: MessagePage) => last.nextCursor ?? undefined,
    refetchInterval: poll ? MESSAGES_POLL_MS : false,
    // Never poll in the background: each fetch marks the counterpart's messages as read.
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    enabled: !!id,
  });
}

export function flattenMessages(data: MessagePages | undefined): Message[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

const TEMP_PREFIX = 'temp-';
export const isPendingMessage = (message: Message) => message.id.startsWith(TEMP_PREFIX);

function mapFirstPage(
  data: MessagePages | undefined,
  update: (items: Message[]) => Message[],
): MessagePages {
  if (!data || data.pages.length === 0) {
    return { pages: [{ items: update([]), nextCursor: null }], pageParams: [undefined] };
  }
  const [first, ...rest] = data.pages;
  return { ...data, pages: [{ ...first!, items: update(first!.items) }, ...rest] };
}

/**
 * Swaps the optimistic copy for the confirmed message. A poll may have replaced the page in
 * the meantime (dropping the temp copy, with or without the real one): insert it if absent,
 * never twice.
 */
export function confirmMessage(items: Message[], tempId: string, message: Message): Message[] {
  const hasReal = items.some((m) => m.id === message.id);
  if (items.some((m) => m.id === tempId)) {
    return hasReal
      ? items.filter((m) => m.id !== tempId)
      : items.map((m) => (m.id === tempId ? message : m));
  }
  return hasReal ? items : [message, ...items];
}

/** Sends a message, showing it straight away (temp id) until the API confirms it. */
export function useSendMessage(id: string) {
  const queryClient = useQueryClient();
  const key = chatKeys.messages(id);
  return useMutation<Message, unknown, string, { tempId: string }>({
    mutationFn: (body) => chatApi.send(id, { body }),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: key });
      const temp: Message = {
        id: `${TEMP_PREFIX}${uuid()}`,
        conversationId: id,
        senderId: useSession.getState().user?.id ?? '',
        body: body.trim(),
        createdAt: new Date().toISOString(),
        readAt: null,
      };
      queryClient.setQueryData<MessagePages>(key, (data) =>
        mapFirstPage(data, (items) => [temp, ...items]),
      );
      return { tempId: temp.id };
    },
    onSuccess: (message, _body, context) => {
      queryClient.setQueryData<MessagePages>(key, (data) =>
        mapFirstPage(data, (items) => confirmMessage(items, context.tempId, message)),
      );
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: chatKeys.list() });
    },
    onError: (_err, _body, context) => {
      if (!context) return;
      queryClient.setQueryData<MessagePages>(key, (data) =>
        data ? mapFirstPage(data, (items) => items.filter((m) => m.id !== context.tempId)) : data,
      );
    },
  });
}

/** Share my phone/email in this conversation; the switch flips at once and rolls back on error. */
export function useSetSharing(id: string) {
  const queryClient = useQueryClient();
  const key = chatKeys.detail(id);
  return useMutation<Conversation, unknown, UpdateSharingBody, { previous?: Conversation }>({
    mutationFn: (body) => chatApi.setSharing(id, body),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      const previous = queryClient.getQueryData<Conversation>(key);
      if (previous) {
        queryClient.setQueryData<Conversation>(key, {
          ...previous,
          mySharing: { ...previous.mySharing, ...body },
        });
      }
      return { previous };
    },
    onSuccess: (conversation) => queryClient.setQueryData(key, conversation),
    onError: (_err, _body, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
  });
}

/** "Falar com o dono" / "Contactar quem encontrou": creates or reuses the conversation. */
export function useStartConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateConversationBody) => chatApi.start(body),
    onSuccess: (conversation) =>
      queryClient.setQueryData(chatKeys.detail(conversation.id), conversation),
  });
}
