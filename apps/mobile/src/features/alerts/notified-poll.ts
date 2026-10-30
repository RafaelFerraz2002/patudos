import { type Alert } from '@patudos/shared';

/** How often my new alert is re-read while "reached N people" is being counted. */
export const NOTIFIED_POLL_MS = 3_000;
/** After this long the fan-out has failed (or the alert predates the count): stop, silently. */
export const NOTIFIED_WAIT_MS = 2 * 60_000;

/**
 * `refetchInterval` of the alert query (decision 57): my ACTIVE alert is re-read every 3 s
 * while `notifiedCount` is still null, for at most 2 min after creation.
 */
export function notifiedPollInterval(
  alert: Alert | undefined,
  now: number = Date.now(),
): number | false {
  if (!alert || !alert.isMine || alert.status !== 'ACTIVE' || alert.notifiedCount !== null) {
    return false;
  }
  return now - Date.parse(alert.createdAt) <= NOTIFIED_WAIT_MS ? NOTIFIED_POLL_MS : false;
}
