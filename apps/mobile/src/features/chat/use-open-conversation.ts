import { type CreateConversationBody } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useStartConversation } from './queries';

/**
 * Starts (or reopens) a conversation and opens it. `pendingId` is the `contextId` being opened,
 * so a list can show the spinner on the right row.
 */
export function useOpenConversation(onError: (err: unknown) => void) {
  const router = useRouter();
  const start = useStartConversation();
  const open = (body: CreateConversationBody) =>
    start.mutate(body, {
      onSuccess: (conversation) =>
        router.push({ pathname: '/chat/[id]', params: { id: conversation.id } }),
      onError,
    });
  return { open, pendingId: start.isPending ? (start.variables?.contextId ?? null) : null };
}
