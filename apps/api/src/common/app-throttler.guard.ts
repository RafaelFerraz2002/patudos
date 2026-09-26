import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeIp, ThrottlerGuard } from '@nestjs/throttler';
import { type Request } from 'express';
import { type Env } from '../config/env.js';
import { type AuthUser } from './auth/auth-user.js';
import { resolveClientIp } from './proxy-ip.js';

/**
 * Global rate-limit guard. Buckets are per user when the request is authenticated
 * (`user:<id>`, so limits documented "per user" hold across networks and users behind one
 * NAT do not share a bucket) and per client IP otherwise (`ip:<ip>`, see proxy-ip.ts).
 * Registered after JwtAuthGuard so `req.user` is already set.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  @Inject(ConfigService)
  private readonly config!: ConfigService<Env, true>;

  protected override async getTracker(
    req: Record<string, unknown>,
  ): Promise<string> {
    const user = req.user as AuthUser | undefined;
    if (user?.id) return `user:${user.id}`;
    const ip = resolveClientIp(
      req as unknown as Request,
      this.config.get('PROXY_SHARED_SECRET', { infer: true }),
    );
    return `ip:${normalizeIp(ip, this.ipv6SubnetPrefix)}`;
  }
}
