import { createHash } from 'node:crypto';
import { type Request } from 'express';
import { resolveClientIp } from './proxy-ip.js';

/**
 * The caller's IP: X-Forwarded-For only when vouched for with PROXY_SHARED_SECRET (our web
 * server), otherwise the socket address (see proxy-ip.ts).
 */
export function clientIp(
  req: Request,
  proxySecret: string | undefined,
): string {
  return resolveClientIp(req, proxySecret);
}

/** Keyed, truncated hash so anonymous submissions can be rate limited without storing the IP. */
export function hashIp(ip: string, secret: string): string {
  return createHash('sha256')
    .update(`${secret}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}
