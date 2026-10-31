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
    expect(env.REFRESH_REUSE_GRACE_SECONDS).toBe(30);
    expect(env.THROTTLE_AUTH_LIMIT).toBe(10);
    expect(env.THROTTLE_REFRESH_LIMIT).toBe(60);
    expect(env.THROTTLE_ACCOUNT_DELETE_LIMIT).toBe(5);
  });

  it('accepts 0 for REFRESH_REUSE_GRACE_SECONDS (window off) but not negatives', () => {
    expect(
      validateEnv({ ...valid, REFRESH_REUSE_GRACE_SECONDS: '0' })
        .REFRESH_REUSE_GRACE_SECONDS,
    ).toBe(0);
    expect(() =>
      validateEnv({ ...valid, REFRESH_REUSE_GRACE_SECONDS: '-1' }),
    ).toThrow(/REFRESH_REUSE_GRACE_SECONDS/);
  });

  it('applies the social and media defaults', () => {
    const env = validateEnv(valid);
    expect(env.THROTTLE_POSTS_LIMIT).toBe(20);
    expect(env.THROTTLE_COMMENTS_LIMIT).toBe(30);
    expect(env.THROTTLE_REPORT_LIMIT).toBe(10);
    expect(env.THROTTLE_UPLOADS_LIMIT).toBe(30);
  });

  it('applies the lost & found defaults', () => {
    const env = validateEnv(valid);
    expect(env.THROTTLE_ALERTS_LIMIT).toBe(10);
    expect(env.THROTTLE_FOUND_LIMIT).toBe(10);
    expect(env.THROTTLE_SIGHTINGS_LIMIT).toBe(20);
    expect(env.THROTTLE_MESSAGES_LIMIT).toBe(30);
    expect(env.THROTTLE_PUBLIC_LIMIT).toBe(5);
    expect(env.THROTTLE_DEVICES_LIMIT).toBe(10);
    expect(env.PROXIMITY_PUSH_DAILY_MAX).toBe(5);
    expect(env.PROXIMITY_INBOX_DAILY_MAX).toBe(30);
    expect(env.PUSH_ENABLED).toBe(true);
    expect(env.PROXY_SHARED_SECRET).toBeUndefined();
    expect(env.EXPO_ACCESS_TOKEN).toBeUndefined();
    expect(env.GEO_FUZZ_SECRET).toBeUndefined();
    expect(env.IP_HASH_SECRET).toBeUndefined();
  });

  it('parses the PUSH_ENABLED boolean', () => {
    expect(validateEnv({ ...valid, PUSH_ENABLED: 'false' }).PUSH_ENABLED).toBe(
      false,
    );
    expect(() => validateEnv({ ...valid, PUSH_ENABLED: 'yes' })).toThrow(
      /PUSH_ENABLED/,
    );
  });

  it('requires PROXY_SHARED_SECRET to be at least 16 chars', () => {
    expect(() =>
      validateEnv({ ...valid, PROXY_SHARED_SECRET: 'short' }),
    ).toThrow(/PROXY_SHARED_SECRET/);
    expect(
      validateEnv({ ...valid, PROXY_SHARED_SECRET: 'p'.repeat(16) })
        .PROXY_SHARED_SECRET,
    ).toBe('p'.repeat(16));
  });

  it('requires the optional hashing secrets to be at least 16 chars', () => {
    expect(() => validateEnv({ ...valid, GEO_FUZZ_SECRET: 'short' })).toThrow(
      /GEO_FUZZ_SECRET/,
    );
    expect(() => validateEnv({ ...valid, IP_HASH_SECRET: 'short' })).toThrow(
      /IP_HASH_SECRET/,
    );
    const env = validateEnv({
      ...valid,
      GEO_FUZZ_SECRET: 'g'.repeat(16),
      IP_HASH_SECRET: 'i'.repeat(16),
    });
    expect(env.GEO_FUZZ_SECRET).toBe('g'.repeat(16));
    expect(env.IP_HASH_SECRET).toBe('i'.repeat(16));
  });

  it('requires GEO_FUZZ_SECRET and IP_HASH_SECRET in production', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => validateEnv(production)).toThrow(/GEO_FUZZ_SECRET/);
    expect(() => validateEnv(production)).toThrow(/IP_HASH_SECRET/);
    expect(() =>
      validateEnv({ ...production, GEO_FUZZ_SECRET: 'g'.repeat(16) }),
    ).toThrow(/IP_HASH_SECRET/);
    const env = validateEnv({
      ...production,
      GEO_FUZZ_SECRET: 'g'.repeat(16),
      IP_HASH_SECRET: 'i'.repeat(16),
    });
    expect(env.NODE_ENV).toBe('production');
    // Outside production they stay optional (fall back to JWT_ACCESS_SECRET).
    expect(() => validateEnv({ ...valid, NODE_ENV: 'test' })).not.toThrow();
  });

  it('parses CORS_ORIGINS as a trimmed list', () => {
    const env = validateEnv({
      ...valid,
      CORS_ORIGINS: ' http://a.test, http://b.test ,',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
  });

  it('parses GOOGLE_OAUTH_CLIENT_IDS: empty = off, a list of client IDs, anything else fails', () => {
    expect(validateEnv(valid).GOOGLE_OAUTH_CLIENT_IDS).toEqual([]);
    expect(
      validateEnv({ ...valid, GOOGLE_OAUTH_CLIENT_IDS: '' })
        .GOOGLE_OAUTH_CLIENT_IDS,
    ).toEqual([]);
    expect(
      validateEnv({
        ...valid,
        GOOGLE_OAUTH_CLIENT_IDS:
          ' 123-abc.apps.googleusercontent.com , 456-def9.apps.googleusercontent.com',
      }).GOOGLE_OAUTH_CLIENT_IDS,
    ).toEqual([
      '123-abc.apps.googleusercontent.com',
      '456-def9.apps.googleusercontent.com',
    ]);
    // A client secret pasted by mistake, or a typo, stops the boot.
    expect(() =>
      validateEnv({ ...valid, GOOGLE_OAUTH_CLIENT_IDS: 'GOCSPX-not-an-id' }),
    ).toThrow(/GOOGLE_OAUTH_CLIENT_IDS/);
    expect(() =>
      validateEnv({
        ...valid,
        GOOGLE_OAUTH_CLIENT_IDS:
          '123-abc.apps.googleusercontent.com,123-abc.apps.googleusercontent.com.evil',
      }),
    ).toThrow(/GOOGLE_OAUTH_CLIENT_IDS/);
  });

  it('throws a readable error listing every missing variable', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL[\s\S]*WEB_BASE_URL/);
  });
});
