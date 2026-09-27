/**
 * Browser error reporting (Sentry), off unless NEXT_PUBLIC_SENTRY_DSN was set at build time
 * (NEXT_PUBLIC_* values are inlined). Without it Sentry.init never runs and the SDK is only
 * loaded lazily behind that check; withSentryConfig still adds a small route manifest to the
 * bundle. Errors only: no tracing, no session replay, no visitor data.
 */
type SentryModule = typeof import('@sentry/nextjs');

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentry: SentryModule | null = null;

if (dsn) {
  void import('@sentry/nextjs').then((Sentry) => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
      tracesSampleRate: 0,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
    });
    sentry = Sentry;
  });
}

/** Next.js navigation hook Sentry asks for; a no-op without a DSN (or before the SDK loads). */
export function onRouterTransitionStart(
  ...args: Parameters<SentryModule['captureRouterTransitionStart']>
) {
  sentry?.captureRouterTransitionStart(...args);
}
