import { type FoundReport, type Match, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { ApiClientError } from '@/api/client';
import { foundApi } from '@/api/found';
import { useSession } from '@/auth/session-store';
import { useOutbox } from '@/offline/outbox-store';
import { foundKeys } from './keys';
import { useCreateFoundReport, useUpdateFoundReport } from './queries';

jest.mock('@/api/found', () => ({
  foundApi: { create: jest.fn(), update: jest.fn() },
}));
jest.mock('@/offline/outbox-photos', () => ({
  stashPhotos: jest.fn(async (id: string, uris: string[]) =>
    uris.map((_, i) => `file:///doc/outbox/${id}/${i}.jpg`),
  ),
  dropPhotos: jest.fn(),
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

const api = foundApi as jest.Mocked<typeof foundApi>;
const offline = new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' });

const USER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const REPORT_ID = '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a';
const PHOTO_ID = '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60';

const report: FoundReport = {
  id: REPORT_ID,
  status: 'OPEN',
  species: 'DOG',
  size: 'MEDIUM',
  colors: ['BLACK'],
  sex: 'UNKNOWN',
  custody: 'WITH_ME',
  note: null,
  location: { lat: 41.15, lng: -8.61 },
  approximate: false,
  foundAt: '2026-09-26T10:00:00.000Z',
  photos: [],
  reporter: {
    id: USER_ID,
    displayName: 'Rui',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    org: null,
  },
  heldAt: null,
  isMine: true,
  matchesCount: 1,
  resolvedAt: null,
  createdAt: '2026-09-26T10:05:00.000Z',
};
const match = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  alertId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  foundReportId: REPORT_ID,
  strategy: 'rules-v1',
  score: 82,
  reasons: [{ code: 'SAME_SPECIES' }],
  dismissedAt: null,
  createdAt: '2026-09-26T10:05:00.000Z',
} as Match;
const body = {
  species: 'DOG' as const,
  size: 'MEDIUM' as const,
  colors: ['BLACK' as const],
  sex: 'UNKNOWN' as const,
  custody: 'WITH_ME' as const,
  note: null,
  location: report.location,
  foundAt: report.foundAt,
  photoIds: [PHOTO_ID],
};

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  useOutbox.getState().clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: USER_ID } as PrivateUser,
  });
});

describe('useCreateFoundReport', () => {
  it('returns { report, matches }, seeds the detail and matches caches and invalidates mine', async () => {
    api.create.mockResolvedValue({ report, matches: [match] });
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useCreateFoundReport(), { wrapper });

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync({ body, localPhotoUris: ['file:///a.jpg'] });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(outcome).toEqual({ queued: false, result: { report, matches: [match] } });
    expect(api.create).toHaveBeenCalledWith(body, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(client.getQueryData(foundKeys.detail(REPORT_ID))).toEqual(report);
    expect(client.getQueryData(foundKeys.matches(REPORT_ID))).toEqual({
      pages: [{ items: [match], nextCursor: null }],
      pageParams: [undefined],
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: foundKeys.mine() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['found', 'nearby'] });
    expect(useOutbox.getState().items).toEqual([]);
  });

  it('queues kind "found" with the local photos and no photo ids when offline', async () => {
    api.create.mockRejectedValue(offline);
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useCreateFoundReport(), { wrapper });

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        body,
        localPhotoUris: ['file:///a.jpg', 'file:///b.jpg'],
      });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(outcome).toEqual({ queued: true });
    const key = api.create.mock.calls[0]?.[1] as string;
    expect(useOutbox.getState().items).toEqual([
      expect.objectContaining({
        id: key,
        kind: 'found',
        userId: USER_ID,
        body: { ...body, photoIds: [] },
        photoUris: [`file:///doc/outbox/${key}/0.jpg`, `file:///doc/outbox/${key}/1.jpg`],
      }),
    ]);
    expect(client.getQueryData(foundKeys.detail(REPORT_ID))).toBeUndefined();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('rethrows API rejections without queueing', async () => {
    api.create.mockRejectedValue(
      new ApiClientError({ statusCode: 422, code: 'FOUND_AT_IN_FUTURE', message: '' }),
    );
    const { result } = await renderHook(() => useCreateFoundReport(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ body, localPhotoUris: [] })).rejects.toMatchObject({
        code: 'FOUND_AT_IN_FUTURE',
      });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(useOutbox.getState().items).toEqual([]);
  });
});

describe('useUpdateFoundReport', () => {
  it('stores the updated report and refreshes my reports and the nearby lists', async () => {
    const reunited = { ...report, status: 'REUNITED' as const };
    api.update.mockResolvedValue(reunited);
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useUpdateFoundReport(REPORT_ID), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ status: 'REUNITED' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.update).toHaveBeenCalledWith(REPORT_ID, { status: 'REUNITED' });
    expect(client.getQueryData(foundKeys.detail(REPORT_ID))).toEqual(reunited);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: foundKeys.mine() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['found', 'nearby'] });
  });
});
