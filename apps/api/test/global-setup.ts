import { execSync } from 'node:child_process';
import pg from 'pg';
import { E2E_ENV } from './e2e-env.js';

/**
 * Wipes the throwaway test database (tmpfs container from docker-compose.test.yml)
 * and applies every migration, so each e2e run starts from a clean, current schema.
 * Set E2E_KEEP_DB=1 to skip the wipe (e.g. to run a single spec while another run is in progress).
 */
export default async function globalSetup() {
  if (!/\/patudos_test(\?|$)/.test(E2E_ENV.DATABASE_URL)) {
    throw new Error('Refusing to reset a database that is not patudos_test');
  }

  if (process.env.E2E_KEEP_DB !== '1') await wipeSchema();

  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, ...E2E_ENV },
  });
}

async function wipeSchema() {
  const client = new pg.Client({ connectionString: E2E_ENV.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;',
    );
  } finally {
    await client.end();
  }
}
