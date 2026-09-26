import { createHash } from 'node:crypto';
import { type Request } from 'express';
import { clientIp, hashIp } from './client-ip.js';

const fakeReq = (headers: Record<string, string>, remoteAddress = '10.0.0.1') =>
  ({
    headers,
    ip: remoteAddress,
    socket: { remoteAddress },
  }) as unknown as Request;

describe('clientIp', () => {
  const secret = 'proxy-secret-0123456789';

  it('uses the socket address, ignoring an unvouched X-Forwarded-For', () => {
    const req = fakeReq({ 'x-forwarded-for': '203.0.113.7' });
    expect(clientIp(req, secret)).toBe('10.0.0.1');
  });

  it('honours X-Forwarded-For vouched for by the proxy secret', () => {
    const req = fakeReq({
      'x-forwarded-for': '203.0.113.7',
      'x-patudos-proxy-secret': secret,
    });
    expect(clientIp(req, secret)).toBe('203.0.113.7');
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
