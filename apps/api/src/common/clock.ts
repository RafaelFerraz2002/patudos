import { SIGHTING_FUTURE_TOLERANCE_MS } from '@patudos/shared';

/**
 * How far ahead of the server clock a client timestamp (lastSeenAt, foundAt, seenAt) may be
 * and still be accepted: phone clocks drift. The same 5 minutes as the shared sighting rule.
 */
export const FUTURE_TOLERANCE_MS = SIGHTING_FUTURE_TOLERANCE_MS;

/** Injectable clock (provider token `CLOCK`): jobs and date rules read "now" from it, tests fix it. */
export interface Clock {
  now(): Date;
}
export const CLOCK = Symbol('CLOCK');
export const systemClock: Clock = { now: () => new Date() };
