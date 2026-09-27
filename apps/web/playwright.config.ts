import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the public pages against a running web + API with the seed data
 * (`pnpm seed`). Locally: `docker compose up` (or `pnpm dev`) then `pnpm --filter web test:e2e`.
 * PLAYWRIGHT_BASE_URL = the web (default http://localhost:3001);
 * PLAYWRIGHT_API_URL = the API, used to find the seeded alert and to check side effects.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  // `next dev` compiles a route on its first request; allow for it.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3001',
    locale: 'pt-PT',
    timezoneId: 'Europe/Lisbon',
    // "Usar a minha localização" in the forms resolves to central Porto.
    geolocation: { latitude: 41.1579, longitude: -8.6291 },
    permissions: ['geolocation'],
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
