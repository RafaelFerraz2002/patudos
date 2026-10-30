import { SIGHTING_FUTURE_TOLERANCE_MS } from '@patudos/shared';

/**
 * How far ahead of the server clock a client timestamp (lastSeenAt, foundAt, seenAt) may be
 * and still be accepted: phone clocks drift. The same 5 minutes as the shared sighting rule.
 */
export const FUTURE_TOLERANCE_MS = SIGHTING_FUTURE_TOLERANCE_MS;
