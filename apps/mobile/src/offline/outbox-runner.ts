import {
  type CreateAlertBody,
  type CreateFoundReportBody,
  type CreateSightingBody,
  MEDIA_ERROR_CODES,
} from '@patudos/shared';
import { type InvalidateQueryFilters, type QueryClient } from '@tanstack/react-query';
import { alertsApi } from '@/api/alerts';
import { ApiClientError } from '@/api/client';
import { foundApi } from '@/api/found';
import { uploadPhoto } from '@/api/uploads';
import { useSession } from '@/auth/session-store';
import { alertKeys } from '@/features/alerts/keys';
import { foundKeys } from '@/features/found/keys';
import { discardOutboxItem } from './outbox-actions';
import {
  type OutboxItem,
  outboxItemsFor,
  type OutboxSightingBody,
  useOutbox,
} from './outbox-store';
import { isOfflineError } from './submit-or-queue';

export interface OutboxDeps {
  queryClient: Pick<QueryClient, 'invalidateQueries'>;
  uploadPhoto?: (uri: string) => Promise<{ id: string }>;
  alertsApi?: Pick<typeof alertsApi, 'create' | 'addSighting'>;
  foundApi?: Pick<typeof foundApi, 'create'>;
}

export interface FlushResult {
  sent: number;
  failed: number;
  /** True when the loop stopped early because the device is (still) offline. */
  offline: boolean;
}

/** Server-side trouble worth retrying later, as opposed to a request the API rejected. */
function isTransient(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  return err.statusCode >= 500 || err.statusCode === 408 || err.statusCode === 429;
}

function errorLabel(err: unknown): string {
  if (err instanceof ApiClientError) return err.code;
  return err instanceof Error ? err.message : String(err);
}

/** The flush running now: an overlapping call waits for it instead of starting another. */
let inFlight: Promise<FlushResult> | null = null;

/** The persisted queue is read asynchronously at start-up; never flush a half-loaded one. */
function outboxHydrated(): Promise<void> {
  if (useOutbox.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useOutbox.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}

/**
 * Sends the signed-in user's queued creations, oldest first and one at a time, with the item
 * id as `Idempotency-Key` (a replay after a lost response returns the same resource).
 * Offline → stop and keep the rest; 5xx/429 → keep for later; any other rejection → `failed`
 * (the user sees it and can delete it). An overlapping call never sends twice: it waits for
 * the running flush and returns its result (so "Enviar primeiro" before a sign-out never goes
 * on while an item is still being sent).
 */
export function flushOutbox(deps: OutboxDeps): Promise<FlushResult> {
  if (inFlight) return inFlight;
  const { status, user } = useSession.getState();
  if (status !== 'signedIn' || !user) {
    return Promise.resolve({ sent: 0, failed: 0, offline: false });
  }
  inFlight = runFlush(deps, user.id).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runFlush(deps: OutboxDeps, userId: string): Promise<FlushResult> {
  const result: FlushResult = { sent: 0, failed: 0, offline: false };
  await outboxHydrated();
  const pending = outboxItemsFor(useOutbox.getState().items, userId).filter(
    (i) => i.status === 'pending',
  );
  for (const item of pending) {
    // The session may end mid-flush (sign-out clears the outbox).
    if (useSession.getState().user?.id !== userId) break;
    const outbox = useOutbox.getState();
    outbox.markSending(item.id);
    try {
      const stale = await send(item, deps);
      discardOutboxItem(item.id);
      result.sent += 1;
      // Not awaited: a refetch that fails must not turn a delivered item into a failure.
      for (const filters of stale) void deps.queryClient.invalidateQueries(filters);
    } catch (err) {
      if (isOfflineError(err)) {
        outbox.markPending(item.id);
        result.offline = true;
        break;
      }
      const isAuth = err instanceof ApiClientError && err.statusCode === 401;
      if (isAuth || isTransient(err)) {
        outbox.markPending(item.id);
        if (isAuth) break;
        continue;
      }
      outbox.markFailed(item.id, errorLabel(err));
      result.failed += 1;
    }
  }
  return result;
}

/**
 * Uploads the item's photos, resuming after the ones a previous attempt already uploaded
 * (their ids are persisted on the item, so a retry never re-sends them).
 */
async function uploadAll(item: OutboxItem, deps: OutboxDeps): Promise<string[]> {
  const upload = deps.uploadPhoto ?? uploadPhoto;
  const ids = [...(item.uploadedPhotoIds ?? [])];
  for (const uri of item.photoUris.slice(ids.length)) {
    ids.push((await upload(uri)).id);
    useOutbox.getState().setUploadedPhotoIds(item.id, [...ids]);
  }
  return ids;
}

/**
 * Uploads the item's photos and runs `create` with their ids. The API deletes photos that stay
 * unlinked for 7 days (#55), so ids an earlier attempt uploaded may be gone: on PHOTO_NOT_FOUND
 * the photos are re-uploaded once from the local copies and the creation is repeated with the
 * same Idempotency-Key. Only when earlier uploads existed (fresh ones cannot have been cleaned).
 */
async function withPhotos<T>(
  item: OutboxItem,
  deps: OutboxDeps,
  create: (photoIds: string[]) => Promise<T>,
): Promise<T> {
  const hadEarlier = (item.uploadedPhotoIds?.length ?? 0) > 0;
  const photoIds = await uploadAll(item, deps);
  try {
    return await create(photoIds);
  } catch (err) {
    const gone = err instanceof ApiClientError && err.code === MEDIA_ERROR_CODES.PHOTO_NOT_FOUND;
    if (!hadEarlier || !gone) throw err;
    useOutbox.getState().setUploadedPhotoIds(item.id, []);
    return create(await uploadAll({ ...item, uploadedPhotoIds: [] }, deps));
  }
}

/** Sends one item and returns the query filters its success makes stale. */
async function send(item: OutboxItem, deps: OutboxDeps): Promise<InvalidateQueryFilters[]> {
  const alerts = deps.alertsApi ?? alertsApi;
  const found = deps.foundApi ?? foundApi;

  switch (item.kind) {
    case 'alert': {
      // Alert photos come from the animal, so there is nothing to upload.
      await alerts.create(item.body as CreateAlertBody, item.id);
      return [{ queryKey: alertKeys.mine() }];
    }
    case 'found': {
      const body = item.body as CreateFoundReportBody;
      if (item.photoUris.length) {
        await withPhotos(item, deps, (photoIds) => found.create({ ...body, photoIds }, item.id));
      } else {
        await found.create(body, item.id);
      }
      return [{ queryKey: foundKeys.mine() }];
    }
    case 'sighting': {
      const { alertId, ...rest } = item.body as OutboxSightingBody;
      const body: CreateSightingBody = rest;
      const add = (photoId: string | null | undefined) =>
        alerts.addSighting(alertId, { ...body, photoId }, item.id);
      if (item.photoUris.length) {
        await withPhotos(item, deps, (photoIds) => add(photoIds[0]));
      } else {
        await add(body.photoId);
      }
      // The alert detail shows sightingsCount, so refresh it too. `exact` keeps this from
      // also refetching the matches list, which lives under the same key prefix.
      return [
        { queryKey: alertKeys.sightings(alertId) },
        { queryKey: alertKeys.detail(alertId), exact: true },
      ];
    }
  }
}
