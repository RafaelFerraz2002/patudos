import { createHash } from 'node:crypto';
import { type Request } from 'express';
import { clientIp, hashIp } from './client-ip.js';

const fakeReq = (ip: string | undefined, remoteAddress?: string) =>
  ({ ip, socket: { remoteAddress } }) as unknown as Request;

describe('clientIp', () => {
  it('prefers req.ip (honours trust proxy)', () => {
    expect(clientIp(fakeReq('203.0.113.7', '10.0.0.1'))).toBe('203.0.113.7');
  });

  it('falls back to the socket address', () => {
    expect(clientIp(fakeReq(undefined, '10.0.0.1'))).toBe('10.0.0.1');
  });

  it('falls back to 0.0.0.0 when nothing is known', () => {
    expect(clientIp(fakeReq(undefined))).toBe('0.0.0.0');
    expect(clientIp({} as Request)).toBe('0.0.0.0');
  });
});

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
