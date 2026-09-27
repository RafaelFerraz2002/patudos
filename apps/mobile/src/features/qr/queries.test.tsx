import { type PrivateUser, type QrInfo, type QrScan } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { qrApi } from '@/api/qr';
import { useSession } from '@/auth/session-store';
import { animalKeys } from '@/features/animals/queries';
import { qrKeys } from './keys';
import { useQrInfo, useQrScans, useRegenerateQr } from './queries';
import { evictQrPng } from './share';

jest.mock('@/api/qr', () => ({
  qrApi: { info: jest.fn(), scans: jest.fn(), regenerate: jest.fn() },
}));
jest.mock('./share', () => ({ downloadQrPng: jest.fn(), evictQrPng: jest.fn() }));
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

const api = qrApi as jest.Mocked<typeof qrApi>;
const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';

const info = (token: string, scansCount = 0): QrInfo => ({
  token,
  url: `https://patudos.test/q/${token}`,
  pngUrl: `/v1/animals/${ANIMAL_ID}/qr.png`,
  pdfUrl: `/v1/animals/${ANIMAL_ID}/qr.pdf`,
  scansCount,
  lastScanAt: null,
});
const scan = (id: string): QrScan => ({
  id,
  animalId: ANIMAL_ID,
  scanner: null,
  location: null,
  message: 'Está comigo',
  contactPhone: null,
  sightingId: null,
  createdAt: '2026-09-27T10:00:00.000Z',
});

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d' } as PrivateUser,
  });
});

describe('useQrInfo', () => {
  it('loads the owner QR info of the animal', async () => {
    api.info.mockResolvedValue(info('t1', 2));
    const { result } = await renderHook(() => useQrInfo(ANIMAL_ID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.info).toHaveBeenCalledWith(ANIMAL_ID);
    expect(result.current.data?.scansCount).toBe(2);
    expect(client.getQueryData(qrKeys.info(ANIMAL_ID))).toEqual(info('t1', 2));
  });

  it('stays idle when signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    const { result } = await renderHook(() => useQrInfo(ANIMAL_ID), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(api.info).not.toHaveBeenCalled();
  });
});

describe('useQrScans', () => {
  it('pages through the scans with the cursor', async () => {
    api.scans
      .mockResolvedValueOnce({ items: [scan('s1')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [scan('s2')], nextCursor: null });
    const { result } = await renderHook(() => useQrScans(ANIMAL_ID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));

    expect(api.scans.mock.calls).toEqual([
      [ANIMAL_ID, undefined],
      [ANIMAL_ID, 'c1'],
    ]);
    expect(result.current.data?.pages.flatMap((p) => p.items.map((s) => s.id))).toEqual([
      's1',
      's2',
    ]);
  });
});

describe('useRegenerateQr', () => {
  it('replaces the cached info, refetches the animal and evicts the old PNG', async () => {
    client.setQueryData(qrKeys.info(ANIMAL_ID), info('old', 3));
    client.setQueryData(qrKeys.png(ANIMAL_ID, 'old'), 'file:///cache/qr-old.png');
    client.setQueryData(animalKeys.detail(ANIMAL_ID), { id: ANIMAL_ID, qrToken: 'old' });
    api.regenerate.mockResolvedValue(info('new', 3));
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    const { result } = await renderHook(() => useRegenerateQr(ANIMAL_ID), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.regenerate).toHaveBeenCalledWith(ANIMAL_ID);
    expect(client.getQueryData(qrKeys.info(ANIMAL_ID))).toEqual(info('new', 3));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: animalKeys.detail(ANIMAL_ID) });
    expect(client.getQueryState(animalKeys.detail(ANIMAL_ID))?.isInvalidated).toBe(true);
    expect(client.getQueryData(qrKeys.png(ANIMAL_ID, 'old'))).toBeUndefined();
    expect(evictQrPng).toHaveBeenCalledWith(ANIMAL_ID, 'old');
  });
});
