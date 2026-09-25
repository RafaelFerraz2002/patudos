import { healthResponseSchema } from '@patudos/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';

export const healthQueryKey = ['health'] as const;

export function useHealth() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: () => apiFetch('/health', { schema: healthResponseSchema }),
    staleTime: 10_000,
  });
}
