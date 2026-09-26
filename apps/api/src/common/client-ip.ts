import { createHash } from 'node:crypto';
import { type Request } from 'express';

/**
 * The caller's IP. `req.ip` honours Express `trust proxy` (see TRUST_PROXY in app.setup.ts);
 * without a real reverse proxy overwriting X-Forwarded-For, clients could spoof it.
 */
export function clientIp(req: Request): string {
  return req.ip ?? req.socket?.remoteAddress ?? '0.0.0.0';
}

/** Keyed, truncated hash so anonymous submissions can be rate limited without storing the IP. */
export function hashIp(ip: string, secret: string): string {
  return createHash('sha256')
    .update(`${secret}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}
