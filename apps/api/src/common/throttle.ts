import { type ExecutionContext } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser } from './auth/auth-user.js';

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

/** Stricter per-IP limit for auth endpoints (login, register, password reset). */
export const AuthThrottle = () => perMinute('THROTTLE_AUTH_LIMIT', 10);
/**
 * Per-IP limit for POST /auth/refresh and /auth/logout. Higher than AuthThrottle: many users
 * share one public IP (mobile CGNAT, school Wi-Fi) and the refresh token is an opaque 32-byte
 * secret, so there is nothing to brute-force here.
 */
export const RefreshThrottle = () => perMinute('THROTTLE_REFRESH_LIMIT', 60);
/** DELETE /me checks the password: keep it from becoming a password oracle (per user). */
export const AccountDeleteThrottle = () =>
  perHour('THROTTLE_ACCOUNT_DELETE_LIMIT', 5);

// --- Social & media (per user) ---
export const PostsThrottle = () => perMinute('THROTTLE_POSTS_LIMIT', 20);
export const CommentsThrottle = () => perMinute('THROTTLE_COMMENTS_LIMIT', 30);
export const ReportsThrottle = () => perMinute('THROTTLE_REPORT_LIMIT', 10);
/** POST /uploads (presigned URL for one photo). */
export const UploadsThrottle = () => perMinute('THROTTLE_UPLOADS_LIMIT', 30);

// --- Lost & found ---
export const AlertsThrottle = () => perHour('THROTTLE_ALERTS_LIMIT', 10);
/**
 * Found reports per hour for this caller: verified organizations register many animals they
 * take in (decision 72), everyone else the personal limit.
 */
export function foundLimitFor(
  user: Pick<AuthUser, 'verifiedOrg'> | undefined,
  limits: { personal: number; organization: number },
): number {
  return user?.verifiedOrg ? limits.organization : limits.personal;
}
export const FoundThrottle = () => {
  const limits = {
    personal: Number(process.env.THROTTLE_FOUND_LIMIT ?? 10),
    organization: Number(process.env.THROTTLE_ORG_FOUND_LIMIT ?? 60),
  };
  return Throttle({
    default: {
      limit: (ctx: ExecutionContext) =>
        foundLimitFor(
          ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user,
          limits,
        ),
      ttl: 3_600_000,
    },
  });
};
export const SightingsThrottle = () => perHour('THROTTLE_SIGHTINGS_LIMIT', 20);
/** Anonymous web submissions (per IP). */
export const PublicThrottle = () => perHour('THROTTLE_PUBLIC_LIMIT', 5);
export const MessagesThrottle = () => perMinute('THROTTLE_MESSAGES_LIMIT', 30);
export const DevicesThrottle = () => perMinute('THROTTLE_DEVICES_LIMIT', 10);

// --- Organizations (per user) ---
/** POST and PATCH /me/organization. */
export const OrgThrottle = () => perHour('THROTTLE_ORG_LIMIT', 10);

// --- Found-animal guidance ---
/**
 * GET /places/nearby: per user with a session, per IP without (per visitor behind the web,
 * which forwards the visitor's IP with the proxy secret).
 */
export const PlacesThrottle = () => perMinute('THROTTLE_PLACES_LIMIT', 30);

// --- Health booklet (per user) ---
/** POST, PATCH and DELETE /animals/:id/health. */
export const HealthThrottle = () => perMinute('THROTTLE_HEALTH_LIMIT', 30);
