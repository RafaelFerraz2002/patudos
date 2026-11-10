import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
  );

/** Every environment variable the API reads, validated once at boot. Documented in .env.example. */
const baseSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
    .default('info'),
  DATABASE_URL: z.url(),
  CORS_ORIGINS: csv,
  WEB_BASE_URL: z.url(),
  /**
   * Global fallback rate limit (requests per minute). Every limit is per signed-in user, or
   * per client IP for anonymous requests (common/app-throttler.guard.ts).
   */
  THROTTLE_DEFAULT_LIMIT: z.coerce.number().int().positive().default(120),
  /** Rate limit for auth endpoints (requests per minute per IP). */
  THROTTLE_AUTH_LIMIT: z.coerce.number().int().positive().default(10),
  /** POST /auth/refresh and /auth/logout (requests per minute per IP; shared CGNAT IPs). */
  THROTTLE_REFRESH_LIMIT: z.coerce.number().int().positive().default(60),
  /** DELETE /me, which checks the password (requests per hour per user). */
  THROTTLE_ACCOUNT_DELETE_LIMIT: z.coerce.number().int().positive().default(5),
  /** Rate limit for POST /reports (requests per minute per user). */
  THROTTLE_REPORT_LIMIT: z.coerce.number().int().positive().default(10),
  /** Rate limits for creating posts / comments (requests per minute per user). */
  THROTTLE_POSTS_LIMIT: z.coerce.number().int().positive().default(20),
  THROTTLE_COMMENTS_LIMIT: z.coerce.number().int().positive().default(30),
  /** POST /uploads, a presigned URL per photo (requests per minute per user). */
  THROTTLE_UPLOADS_LIMIT: z.coerce.number().int().positive().default(30),
  /** Lost & found creation limits (requests per hour per user). */
  THROTTLE_ALERTS_LIMIT: z.coerce.number().int().positive().default(10),
  THROTTLE_FOUND_LIMIT: z.coerce.number().int().positive().default(10),
  THROTTLE_SIGHTINGS_LIMIT: z.coerce.number().int().positive().default(20),
  /** Found reports by a VERIFIED organization (requests per hour per user; decision 72). */
  THROTTLE_ORG_FOUND_LIMIT: z.coerce.number().int().positive().default(60),
  /** POST and PATCH /me/organization (requests per hour per user). */
  THROTTLE_ORG_LIMIT: z.coerce.number().int().positive().default(10),
  /** Chat messages (requests per minute per user). */
  THROTTLE_MESSAGES_LIMIT: z.coerce.number().int().positive().default(30),
  /** Anonymous web submissions: sightings / "I found this animal" (requests per hour per IP). */
  THROTTLE_PUBLIC_LIMIT: z.coerce.number().int().positive().default(5),
  /** GET /places/nearby (requests per minute per user, or per IP / web visitor). */
  THROTTLE_PLACES_LIMIT: z.coerce.number().int().positive().default(30),
  /** Health booklet writes: POST/PATCH/DELETE /animals/:id/health (requests per minute per user). */
  THROTTLE_HEALTH_LIMIT: z.coerce.number().int().positive().default(30),
  /** Push device registration (requests per minute per user). */
  THROTTLE_DEVICES_LIMIT: z.coerce.number().int().positive().default(10),
  /**
   * Shared with the web server, which sends it in X-Patudos-Proxy-Secret with the visitor's
   * IP in X-Forwarded-For. Unset = X-Forwarded-For is never trusted (common/proxy-ip.ts).
   */
  PROXY_SHARED_SECRET: z.string().min(16).optional(),
  /** Secret for hashing anonymous submitters' IPs. Falls back to JWT_ACCESS_SECRET. */
  IP_HASH_SECRET: z.string().min(16).optional(),

  // --- Auth ---
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /**
   * Seconds after a rotation during which presenting the token that was just rotated answers
   * 401 without revoking its family (a lost response being retried, or parallel refreshes).
   * Later reuse is treated as theft and revokes the family. 0 disables the window.
   */
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).default(30),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  /**
   * OAuth client IDs accepted as the Google ID token audience (decision 235): the WEB client ID
   * the app passes as webClientId, plus any future iOS client. Empty = Google sign-in off
   * (POST /auth/google → 404 GOOGLE_SIGN_IN_DISABLED, no Google client created). Each value must
   * look like a client ID, so a pasted client secret stops the boot.
   */
  GOOGLE_OAUTH_CLIENT_IDS: csv.pipe(
    z.array(
      z
        .string()
        .regex(
          /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/,
          'Not a Google OAuth client ID (<digits>-<id>.apps.googleusercontent.com)',
        ),
    ),
  ),

  // --- Object storage (S3 compatible) ---
  S3_ENDPOINT: z.url(),
  /** Endpoint as reachable by clients (presigned URLs, public photo URLs). Defaults to S3_ENDPOINT. */
  S3_PUBLIC_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET_INCOMING: z.string().default('incoming'),
  S3_BUCKET_PUBLIC: z.string().default('public'),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  // --- Email (SMTP) ---
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  MAIL_FROM: z.string().min(3).default('Patudos <no-reply@patudos.local>'),

  // --- Push notifications (Expo) ---
  /** false disables sending (notifications are still stored in the inbox). */
  PUSH_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Optional Expo access token (only needed with "enhanced push security"). */
  EXPO_ACCESS_TOKEN: z.string().optional(),
  /** Max proximity pushes (ALERT_NEARBY / FOUND_NEARBY) per user per day. */
  PROXIMITY_PUSH_DAILY_MAX: z.coerce.number().int().positive().default(5),
  /**
   * Max proximity notifications stored in a user's inbox per day; past it the fan-out skips
   * them (and they do not count in the owner's "reached N people").
   */
  PROXIMITY_INBOX_DAILY_MAX: z.coerce.number().int().positive().default(30),

  /**
   * The daily health booklet reminder job (09:00 Europe/Lisbon). false = never runs (the e2e
   * suite calls HealthRemindersService.runForDay with fixed days instead).
   */
  HEALTH_REMINDERS_CRON_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  /**
   * The daily cleanup of unused photos (04:00 Europe/Lisbon). false = never runs (the e2e
   * suite calls PhotoCleanupService.sweep).
   */
  PHOTO_CLEANUP_CRON_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  // --- Error reporting (optional; read by src/instrument.ts before Nest boots) ---
  /** Sentry DSN; unset = error reporting off. */
  SENTRY_DSN: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.url().optional(),
  ),
  /** Sentry environment name; defaults to NODE_ENV. */
  SENTRY_ENVIRONMENT: z.string().optional(),
  /** Release name shown in Sentry (e.g. the image tag). */
  SENTRY_RELEASE: z.string().optional(),
  /** Share of requests traced for performance (0 to 1); 0 = errors only. */
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),

  // --- Lost & found ---
  /** Seed secret for the deterministic public-location fuzz. Falls back to JWT_ACCESS_SECRET. */
  GEO_FUZZ_SECRET: z.string().min(16).optional(),
});

/**
 * In production the hashing secrets must be set explicitly: falling back to
 * JWT_ACCESS_SECRET would tie the location fuzz and IP hashes to a key that gets rotated.
 */
export const envSchema = baseSchema.superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  for (const key of ['GEO_FUZZ_SECRET', 'IP_HASH_SECRET'] as const) {
    if (!env[key]) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: 'Required when NODE_ENV=production',
      });
    }
  }
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data;
}
