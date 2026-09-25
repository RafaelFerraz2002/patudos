import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from './client';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Don't hammer the API on 4xx; do retry network blips once.
        retry: (failureCount, error) =>
          failureCount < 1 &&
          !(error instanceof ApiClientError && error.statusCode >= 400 && error.statusCode < 500),
      },
    },
  });
}
