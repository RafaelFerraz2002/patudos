/** Environment used by the e2e suite. Matches docker-compose.test.yml. No secrets here. */
export const E2E_ENV = {
  NODE_ENV: 'test',
  PORT: '0',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://patudos:patudos@localhost:5433/patudos_test',
  CORS_ORIGINS: 'http://localhost:3001',
  WEB_BASE_URL: 'http://localhost:3001',
} as const;
