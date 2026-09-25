import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { ApiClientError, apiFetch } from '@/api/client';
import { useHealth } from './use-health';

jest.mock('@/api/client', () => {
  const actual = jest.requireActual('@/api/client');
  return { ...actual, apiFetch: jest.fn() };
});
const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

function wrapper({ children }: PropsWithChildren) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useHealth', () => {
  it('returns the parsed health payload', async () => {
    apiFetchMock.mockResolvedValue({
      status: 'ok',
      version: '0.0.1',
      db: true,
      postgis: '3.5.0',
      timestamp: '2026-09-25T00:00:00.000Z',
    });
    const { result } = await renderHook(() => useHealth(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.status).toBe('ok');
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/health',
      expect.objectContaining({ schema: expect.anything() }),
    );
  });

  it('exposes API errors', async () => {
    apiFetchMock.mockRejectedValue(
      new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' }),
    );
    const { result } = await renderHook(() => useHealth(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as ApiClientError).code).toBe('NETWORK_ERROR');
  });
});
