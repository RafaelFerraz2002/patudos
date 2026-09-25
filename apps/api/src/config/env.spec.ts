import { validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  WEB_BASE_URL: 'http://localhost:3001',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
  S3_ENDPOINT: 'http://localhost:9000',
  S3_ACCESS_KEY: 'a',
  S3_SECRET_KEY: 'b',
  SMTP_HOST: 'localhost',
};

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
  });

  it('parses CORS_ORIGINS as a trimmed list', () => {
    const env = validateEnv({
      ...valid,
      CORS_ORIGINS: ' http://a.test, http://b.test ,',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
  });

  it('throws a readable error listing every missing variable', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL[\s\S]*WEB_BASE_URL/);
  });
});
