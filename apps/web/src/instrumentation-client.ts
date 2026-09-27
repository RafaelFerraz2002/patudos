/**
 * Browser error reporting (Sentry), off unless NEXT_PUBLIC_SENTRY_DSN was set at build time
 * (NEXT_PUBLIC_* values are inlined, so without it the SDK is not even in the bundle).
 * Errors only: no tracing, no session replay, no visitor data.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  void import('@sentry/nextjs').then((Sentry) =>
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
    }),
  );
}
