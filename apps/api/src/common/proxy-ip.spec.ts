import { type Request } from 'express';
import { resolveClientIp } from './proxy-ip.js';

const SECRET = 'proxy-secret-0123456789';

const fakeReq = (
  headers: Record<string, string | string[]>,
  remoteAddress: string | undefined = '10.0.0.5',
) =>
  ({
    headers,
    ip: remoteAddress,
    socket: { remoteAddress },
  }) as unknown as Request;

describe('resolveClientIp', () => {
  it('returns the socket address when there is no forwarding header', () => {
    expect(resolveClientIp(fakeReq({}), SECRET)).toBe('10.0.0.5');
  });

  it('ignores X-Forwarded-For without the proxy secret', () => {
    const req = fakeReq({ 'x-forwarded-for': '203.0.113.7' });
    expect(resolveClientIp(req, SECRET)).toBe('10.0.0.5');
  });

  it('ignores X-Forwarded-For with a wrong secret (of any length)', () => {
    for (const given of ['nope', `${SECRET}x`, SECRET.replace('0', '1')]) {
      const req = fakeReq({
        'x-forwarded-for': '203.0.113.7',
        'x-patudos-proxy-secret': given,
      });
      expect(resolveClientIp(req, SECRET)).toBe('10.0.0.5');
    }
  });

  it('honours the first X-Forwarded-For entry with the right secret', () => {
    const req = fakeReq({
      'x-forwarded-for': ' 203.0.113.7 , 10.0.0.1',
      'x-patudos-proxy-secret': SECRET,
    });
    expect(resolveClientIp(req, SECRET)).toBe('203.0.113.7');
  });

  it('never trusts the header when no secret is configured', () => {
    const req = fakeReq({
      'x-forwarded-for': '203.0.113.7',
      'x-patudos-proxy-secret': '',
    });
    expect(resolveClientIp(req, undefined)).toBe('10.0.0.5');
  });

  it('falls back to the socket address when the vouched header is empty', () => {
    const req = fakeReq({
      'x-forwarded-for': '',
      'x-patudos-proxy-secret': SECRET,
    });
    expect(resolveClientIp(req, SECRET)).toBe('10.0.0.5');
  });

  it('falls back to 0.0.0.0 when nothing is known', () => {
    expect(
      resolveClientIp({ headers: {}, socket: {} } as Request, SECRET),
    ).toBe('0.0.0.0');
    expect(resolveClientIp({ headers: {} } as Request, SECRET)).toBe('0.0.0.0');
  });
});
