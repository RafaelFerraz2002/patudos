import { type PublicQrFoundBody, type QrInfo } from '@patudos/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/api/client';
import { qrApi } from '@/api/qr';
import { useSession } from '@/auth/session-store';
import { animalKeys } from '@/features/animals/queries';
import { qrKeys } from './keys';
import { downloadQrPng, evictQrPng } from './share';

type ScanPage = Awaited<ReturnType<typeof qrApi.scans>>;

/** Owner view of the animal's collar QR (token, public URL, tag paths, scans count). */
export function useQrInfo(animalId: string | undefined) {
  const session = useSession((s) => s.status);
  return useQuery({
    queryKey: qrKeys.info(animalId ?? ''),
    queryFn: () => qrApi.info(animalId as string),
    enabled: !!animalId && session === 'signedIn',
  });
}

/** Finds sent from the QR page, newest first. */
export function useQrScans(animalId: string | undefined) {
  const session = useSession((s) => s.status);
  return useInfiniteQuery({
    queryKey: qrKeys.scans(animalId ?? ''),
    queryFn: ({ pageParam }) => qrApi.scans(animalId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: ScanPage) => last.nextCursor ?? undefined,
    enabled: !!animalId && session === 'signedIn',
  });
}

/** Local file URI of the QR PNG (downloaded with the bearer; one file per token). */
export function useQrPng(animalId: string, info: QrInfo | undefined) {
  return useQuery({
    queryKey: qrKeys.png(animalId, info?.token ?? ''),
    queryFn: () => downloadQrPng(animalId, (info as QrInfo).token, (info as QrInfo).pngUrl),
    enabled: !!info,
    staleTime: Infinity,
  });
}

/**
 * New token. The response replaces the cached QR info, the animal detail refetches (its
 * `qrToken` changed) and the old PNG is evicted from the cache directory.
 */
export function useRegenerateQr(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => qrApi.regenerate(animalId),
    onSuccess: (info) => {
      const previous = queryClient.getQueryData<QrInfo>(qrKeys.info(animalId));
      queryClient.setQueryData<QrInfo>(qrKeys.info(animalId), info);
      void queryClient.invalidateQueries({ queryKey: animalKeys.detail(animalId) });
      if (previous && previous.token !== info.token) {
        queryClient.removeQueries({ queryKey: qrKeys.png(animalId, previous.token) });
        evictQrPng(animalId, previous.token);
      }
    },
  });
}

const isNotFound = (err: unknown) =>
  err instanceof ApiClientError && (err.statusCode === 404 || err.code === 'QR_NOT_FOUND');

/** Public page behind the collar QR. A 404 (unknown or regenerated token) is not retried. */
export function usePublicQr(token: string | undefined) {
  return useQuery({
    queryKey: qrKeys.public(token ?? ''),
    queryFn: () => qrApi.publicPage(token as string),
    enabled: !!token,
    retry: (count, err) => !isNotFound(err) && count < 2,
  });
}

/** "Encontrei este animal" from the app; resolves to the new scan id. */
export function useQrFound(token: string) {
  return useMutation({
    mutationFn: (body: PublicQrFoundBody) => qrApi.found(token, body),
  });
}
