import { createHash } from 'node:crypto';

/** Keyed, truncated hash so anonymous submissions can be rate limited without storing the IP. */
export function hashIp(ip: string, secret: string): string {
  return createHash('sha256')
    .update(`${secret}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}
