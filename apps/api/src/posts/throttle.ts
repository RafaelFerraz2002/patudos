import { Throttle } from '@nestjs/throttler';

/**
 * Per-user write limits for posts and comments (per minute). Like `AuthThrottle`, the
 * limit is read from the environment at class-definition time because decorators cannot
 * inject ConfigService; e2e raises it so rejected requests (422/404 count too) don't
 * trip it mid-suite.
 */
const perMinute = (envName: string, fallback: number) =>
  Throttle({
    default: { limit: Number(process.env[envName] ?? fallback), ttl: 60_000 },
  });

export const PostsThrottle = () => perMinute('THROTTLE_POSTS_LIMIT', 20);
export const CommentsThrottle = () => perMinute('THROTTLE_COMMENTS_LIMIT', 30);
