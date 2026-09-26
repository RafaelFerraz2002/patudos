import { timingSafeEqual } from 'node:crypto';
import { type Request } from 'express';

/** Header the web server sends with PROXY_SHARED_SECRET to vouch for its X-Forwarded-For. */
export const PROXY_SECRET_HEADER = 'x-patudos-proxy-secret';

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The caller's IP. The first `X-Forwarded-For` entry is honoured only when the request also
 * carries `X-Patudos-Proxy-Secret` equal to `secret` (our own web server, forwarding its
 * visitor); anyone else reaching the API gets the socket address, so a spoofed header
 * cannot pick another rate-limit bucket. No secret configured → the header is never trusted.
 */
export function resolveClientIp(
  req: Request,
  secret: string | undefined,
): string {
  const socketIp = req.socket?.remoteAddress ?? req.ip ?? '0.0.0.0';
  if (!secret) return socketIp;
  const given = firstHeader(req.headers?.[PROXY_SECRET_HEADER]);
  if (!given || !sameSecret(given, secret)) return socketIp;
  const forwarded = firstHeader(req.headers['x-forwarded-for'])
    ?.split(',')[0]
    ?.trim();
  return forwarded || socketIp;
}
