import {
  type CreateHealthEntryBody,
  type HealthEntry,
  type HealthEntryType,
  type PrivateUser,
  type UpdateHealthEntryBody,
} from '@patudos/shared';
import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { meApi } from '@/api/auth';
import { healthApi } from '@/api/health';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';
import { healthKeys } from './keys';

type EntryPage = { items: HealthEntry[]; nextCursor: string | null };
type UpcomingPage = Awaited<ReturnType<typeof healthApi.upcoming>>;

const WEIGHT_ONLY = ['WEIGHT'] as const satisfies readonly HealthEntryType[];

function useSignedIn() {
  return useSession((s) => s.status) === 'signedIn';
}

/** History of one animal (newest event first), optionally filtered by type. */
export function useHealthEntries(animalId: string, types: readonly HealthEntryType[]) {
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: healthKeys.list(animalId, types),
    queryFn: ({ pageParam }) => healthApi.list(animalId, { types, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: EntryPage) => last.nextCursor ?? undefined,
    enabled: signedIn && !!animalId,
  });
}

/** An entry already on screen (history or upcoming pages), so the form opens without a spinner. */
function cachedEntry(client: QueryClient, animalId: string, entryId: string) {
  const pages = [
    ...client.getQueriesData<InfiniteData<EntryPage>>({ queryKey: healthKeys.listsOf(animalId) }),
    ...client.getQueriesData<InfiniteData<UpcomingPage>>({ queryKey: healthKeys.upcomingAll() }),
  ];
  for (const [, data] of pages) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((e) => e.id === entryId && e.animalId === animalId);
      if (found) {
        const { animal: _animal, ...entry } = found as HealthEntry & { animal?: unknown };
        return entry as HealthEntry;
      }
    }
  }
  return undefined;
}

/** One entry (edit form, "Registar como feito"); seeded from the cached lists, then refreshed. */
export function useHealthEntry(animalId: string, entryId: string | undefined) {
  const signedIn = useSignedIn();
  const client = useQueryClient();
  return useQuery({
    queryKey: healthKeys.entry(animalId, entryId ?? ''),
    queryFn: () => healthApi.get(animalId, entryId as string),
    initialData: () => (entryId ? cachedEntry(client, animalId, entryId) : undefined),
    // Seeded data is shown at once but always re-read: it may come from an old page.
    initialDataUpdatedAt: 0,
    enabled: signedIn && !!animalId && !!entryId,
  });
}

/** Pending entries (`nextDueAt ASC`) of all my animals, or of one (its "Saúde" tab). */
export function useUpcomingHealth(animalId?: string) {
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: healthKeys.upcoming(animalId),
    queryFn: ({ pageParam }) => healthApi.upcoming({ animalId, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: UpcomingPage) => last.nextCursor ?? undefined,
    enabled: signedIn,
  });
}

/** The latest weight and the one before it. */
export function useLatestWeights(animalId: string) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: healthKeys.weights(animalId),
    queryFn: async () => (await healthApi.list(animalId, { types: WEIGHT_ONLY, limit: 2 })).items,
    enabled: signedIn && !!animalId,
  });
}

function invalidateBooklet(client: QueryClient) {
  return client.invalidateQueries({ queryKey: healthKeys.all });
}

export function useCreateHealthEntry(animalId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateHealthEntryBody) => healthApi.create(animalId, body),
    onSuccess: (entry) => {
      client.setQueryData(healthKeys.entry(animalId, entry.id), entry);
      void invalidateBooklet(client);
    },
  });
}

export function useUpdateHealthEntry(animalId: string, entryId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateHealthEntryBody) => healthApi.update(animalId, entryId, body),
    onSuccess: (entry) => {
      client.setQueryData(healthKeys.entry(animalId, entryId), entry);
      void invalidateBooklet(client);
    },
  });
}

export function useDeleteHealthEntry(animalId: string, entryId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => healthApi.remove(animalId, entryId),
    onSuccess: () => {
      client.removeQueries({ queryKey: healthKeys.entry(animalId, entryId) });
      void invalidateBooklet(client);
    },
  });
}

/** "Lembretes de saúde" (`PATCH /me`): flips at once, back on failure. */
export function useSetHealthReminders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (healthReminders: boolean) => meApi.update({ healthReminders }),
    onMutate: async (healthReminders) => {
      await client.cancelQueries({ queryKey: meQueryKey });
      const previous = client.getQueryData<PrivateUser>(meQueryKey);
      if (previous) client.setQueryData<PrivateUser>(meQueryKey, { ...previous, healthReminders });
      return { previous };
    },
    onError: (_err, _value, context) => {
      if (context?.previous) client.setQueryData(meQueryKey, context.previous);
    },
    onSuccess: (user) => {
      client.setQueryData(meQueryKey, user);
      useSession.getState().setUser(user);
    },
  });
}
