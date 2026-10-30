import { createHash } from 'node:crypto';
import { hashIp } from './client-ip.js';

describe('hashIp', () => {
  it('is the first 32 hex chars of sha256(secret:ip)', () => {
    const expected = createHash('sha256')
      .update('s3cret:203.0.113.7')
      .digest('hex')
      .slice(0, 32);
    expect(hashIp('203.0.113.7', 's3cret')).toBe(expected);
    expect(hashIp('203.0.113.7', 's3cret')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('depends on both the ip and the secret', () => {
    const base = hashIp('203.0.113.7', 's3cret');
    expect(hashIp('203.0.113.8', 's3cret')).not.toBe(base);
    expect(hashIp('203.0.113.7', 'other')).not.toBe(base);
  });
});
