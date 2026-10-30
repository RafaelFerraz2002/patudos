import {
  type AdminOrganizationActionBody,
  type OrganizationInput,
  type OrganizationPatch,
  type OwnOrganization,
} from '@patudos/shared';
import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { adminApi, type OrganizationStatus } from '@/api/admin';
import { ApiClientError } from '@/api/client';
import { myOrganizationApi, organizationsApi } from '@/api/organizations';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';

export const orgKeys = {
  mine: ['me', 'organization'] as const,
  all: ['organizations'] as const,
  detail: (slug: string) => ['organizations', slug] as const,
  foundReports: (slug: string) => ['organizations', slug, 'found-reports'] as const,
  adminAll: ['admin', 'organizations'] as const,
  adminList: (status: OrganizationStatus) => ['admin', 'organizations', 'list', status] as const,
  adminDetail: (id: string) => ['admin', 'organizations', 'detail', id] as const,
};

export function isOrgNotFound(err: unknown): boolean {
  return err instanceof ApiClientError && (err.code === 'ORG_NOT_FOUND' || err.statusCode === 404);
}

/** My organization, or null when the account has none (404 ORG_NOT_FOUND is not an error here). */
export function useMyOrganization(enabled = true) {
  const status = useSession((s) => s.status);
  return useQuery({
    queryKey: orgKeys.mine,
    queryFn: async (): Promise<OwnOrganization | null> => {
      try {
        return await myOrganizationApi.get();
      } catch (err) {
        if (isOrgNotFound(err)) return null;
        throw err;
      }
    },
    enabled: status === 'signedIn' && enabled,
  });
}

/**
 * The public name, logo and seal of an organization show up in every list (R3): after it
 * changes, refetch the account, the map, the feeds and the organization pages.
 */
function invalidateOrgViews(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: meQueryKey, exact: true });
  void queryClient.invalidateQueries({ queryKey: ['map'] });
  void queryClient.invalidateQueries({ queryKey: ['feed'] });
  void queryClient.invalidateQueries({ queryKey: orgKeys.all });
}

export type SaveOrganizationVariables =
  { mode: 'create'; body: OrganizationInput } | { mode: 'update'; body: OrganizationPatch };

/** Request (POST) or edit / resubmit (PATCH) my organization. */
export function useSaveOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: SaveOrganizationVariables) =>
      vars.mode === 'create'
        ? myOrganizationApi.create(vars.body)
        : myOrganizationApi.update(vars.body),
    onSuccess: (org) => {
      queryClient.setQueryData(orgKeys.mine, org);
      invalidateOrgViews(queryClient);
    },
  });
}

/** Withdraw the request / stop being an organization: the account is personal again. */
export function useDeleteOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => myOrganizationApi.remove(),
    onSuccess: () => {
      queryClient.setQueryData(orgKeys.mine, null);
      invalidateOrgViews(queryClient);
    },
  });
}

export function useOrganization(slug: string | undefined) {
  return useQuery({
    queryKey: orgKeys.detail(slug ?? ''),
    queryFn: () => organizationsApi.get(slug as string),
    enabled: !!slug,
  });
}

/** OPEN found reports of a verified organization (the animals it has taken in). */
export function useOrganizationFoundReports(slug: string | undefined, enabled = true) {
  return useInfiniteQuery({
    queryKey: orgKeys.foundReports(slug ?? ''),
    queryFn: ({ pageParam }) => organizationsApi.foundReports(slug as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!slug && enabled,
  });
}

// ---------- admin ----------

export function useAdminOrganizations(status: OrganizationStatus, enabled = true) {
  return useInfiniteQuery({
    queryKey: orgKeys.adminList(status),
    queryFn: ({ pageParam }) => adminApi.organizations({ status, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/**
 * Pending requests for the profile entry: the first page only (no total in a cursor page), so
 * a full page with more after it reads "20+".
 */
export function usePendingOrganizationsCount(enabled: boolean) {
  return useQuery({
    queryKey: [...orgKeys.adminList('PENDING'), 'count'] as const,
    queryFn: () => adminApi.organizations({ status: 'PENDING' }),
    select: (page) =>
      page.items.length === 0
        ? null
        : page.nextCursor
          ? `${page.items.length}+`
          : String(page.items.length),
    enabled,
    staleTime: 60_000,
  });
}

export function useAdminOrganization(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: orgKeys.adminDetail(id ?? ''),
    queryFn: () => adminApi.organization(id as string),
    enabled: !!id && enabled,
  });
}

/** Approve, reject or revoke; every admin list and the public views are refetched after. */
export function useReviewOrganization(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AdminOrganizationActionBody) => adminApi.reviewOrganization(id, body),
    onSuccess: (org) => {
      queryClient.setQueryData(orgKeys.adminDetail(id), org);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'organizations', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['map'] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: orgKeys.all });
    },
    onSettled: (_data, err) => {
      // 409: someone else decided first — show the current state.
      if (err) void queryClient.invalidateQueries({ queryKey: orgKeys.adminDetail(id) });
    },
  });
}
