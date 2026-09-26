import { ApiClientError } from '@/api/client';
import { UPLOAD_ERROR_CODES } from '@/api/uploads';
import { stashPhotos } from './outbox-photos';
import { type OutboxBody, type OutboxKind, useOutbox } from './outbox-store';

/**
 * The request never reached the API (no network, DNS, timeout). `apiFetch` reports those as
 * statusCode 0; an oversized photo also uses 0 but retrying it would never help.
 */
export function isOfflineError(err: unknown): boolean {
  return (
    err instanceof ApiClientError &&
    err.statusCode === 0 &&
    err.code !== UPLOAD_ERROR_CODES.FILE_TOO_LARGE
  );
}

export interface SubmitOrQueueInput<T> {
  /** A fresh UUID (`uuid()`), used as the Idempotency-Key now and when the outbox replays. */
  id: string;
  kind: OutboxKind;
  userId: string;
  /** The create body as the outbox will replay it (sightings carry their `alertId`). */
  body: OutboxBody;
  /** Local photo URIs; the outbox keeps its own copies and uploads them at flush time. */
  photoUris: string[];
  run: (idempotencyKey: string) => Promise<T>;
}

export type SubmitOrQueueResult<T> = { queued: false; result: T } | { queued: true };

/**
 * Sends an emergency creation now; when the device is offline it is queued in the outbox
 * instead and sent later by `flushOutbox`. Any other error is rethrown for the form to show.
 */
export async function submitOrQueue<T>(
  input: SubmitOrQueueInput<T>,
): Promise<SubmitOrQueueResult<T>> {
  try {
    return { queued: false, result: await input.run(input.id) };
  } catch (err) {
    if (!isOfflineError(err)) throw err;
    const photoUris = await stashPhotos(input.id, input.photoUris);
    useOutbox.getState().enqueue({
      id: input.id,
      kind: input.kind,
      userId: input.userId,
      body: input.body,
      photoUris,
    });
    return { queued: true };
  }
}
