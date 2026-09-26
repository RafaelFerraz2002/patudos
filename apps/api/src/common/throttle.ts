import { Throttle } from '@nestjs/throttler';

/**
 * Per-route rate limits. Limits are read from the environment at class-definition time
 * (decorators cannot inject ConfigService) and validated separately in config/env.ts;
 * e2e raises them so rejected requests (422/404 count too) don't trip them mid-suite.
 */
export const perMinute = (envName: string, fallback: number) =>
  Throttle({
    default: { limit: Number(process.env[envName] ?? fallback), ttl: 60_000 },
  });

export const perHour = (envName: string, fallback: number) =>
  Throttle({
    default: {
      limit: Number(process.env[envName] ?? fallback),
      ttl: 3_600_000,
    },
  });

/** Stricter per-IP limit for auth endpoints. */
export const AuthThrottle = () => perMinute('THROTTLE_AUTH_LIMIT', 10);

// --- Lost & found ---
export const AlertsThrottle = () => perHour('THROTTLE_ALERTS_LIMIT', 10);
export const FoundThrottle = () => perHour('THROTTLE_FOUND_LIMIT', 10);
export const SightingsThrottle = () => perHour('THROTTLE_SIGHTINGS_LIMIT', 20);
/** Anonymous web submissions (per IP). */
export const PublicThrottle = () => perHour('THROTTLE_PUBLIC_LIMIT', 5);
export const MessagesThrottle = () => perMinute('THROTTLE_MESSAGES_LIMIT', 30);
export const DevicesThrottle = () => perMinute('THROTTLE_DEVICES_LIMIT', 10);
