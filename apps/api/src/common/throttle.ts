import { Throttle } from '@nestjs/throttler';

/**
 * Stricter per-IP limit for auth endpoints. Read from the environment at class-definition time
 * (decorators cannot inject ConfigService); validated separately in config/env.ts.
 */
export const AuthThrottle = () =>
  Throttle({
    default: {
      limit: Number(process.env.THROTTLE_AUTH_LIMIT ?? 10),
      ttl: 60_000,
    },
  });
