import * as Sentry from '@sentry/nestjs';
import dotenv from 'dotenv';

/**
 * Error reporting (Sentry). Imported first by main.ts so it runs before Nest loads.
 * Without SENTRY_DSN nothing is initialised and every Sentry call is a no-op.
 * The e2e suite injects its own environment, so apps/api/.env is only read outside tests.
 */
if (process.env.NODE_ENV !== 'test') dotenv.config({ quiet: true });

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0'),
    // RGPD: stack traces only. No user info, cookies, headers, bodies (passwords, messages),
    // query strings (coordinates) or DB parameters. The global filter reports 5xx only.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
    },
  });
}
