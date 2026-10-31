import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { COMMON_ERROR_CODES, AUTH_ERROR_CODES } from '@patudos/shared';
import { type Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AppError } from '../errors/app-error.js';
import { type AccessTokenPayload, type AuthUser } from './auth-user.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

/**
 * Global guard: every route needs a valid access token unless marked @Public().
 * On public routes a valid token still populates req.user (for OptionalUser).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const token = extractBearer(req.headers.authorization);

    if (!token) {
      if (isPublic) return true;
      throw new AppError(
        COMMON_ERROR_CODES.UNAUTHORIZED,
        HttpStatus.UNAUTHORIZED,
        'Missing access token',
      );
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      if (isPublic) return true;
      throw new AppError(
        COMMON_ERROR_CODES.UNAUTHORIZED,
        HttpStatus.UNAUTHORIZED,
        'Invalid or expired access token',
      );
    }

    // One indexed lookup per request so deletions, suspensions and revoked sessions take effect
    // immediately.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        status: true,
        tokenVersion: true,
        organization: { select: { verificationStatus: true } },
      },
    });
    if (!user) {
      if (isPublic) return true;
      throw new AppError(
        COMMON_ERROR_CODES.UNAUTHORIZED,
        HttpStatus.UNAUTHORIZED,
        'User no longer exists',
      );
    }
    if (user.status === 'SUSPENDED') {
      throw new AppError(
        AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
        HttpStatus.FORBIDDEN,
        'Account suspended',
      );
    }
    // Every session was revoked after this token was issued (password reset, Google link,
    // suspension: decision 269). A token without the claim predates it and counts as 0.
    if ((payload.tv ?? 0) !== user.tokenVersion) {
      if (isPublic) return true;
      throw new AppError(
        COMMON_ERROR_CODES.UNAUTHORIZED,
        HttpStatus.UNAUTHORIZED,
        'Access token revoked',
      );
    }

    req.user = {
      id: user.id,
      role: user.role,
      verifiedOrg: user.organization?.verificationStatus === 'VERIFIED',
    };
    return true;
  }
}

function extractBearer(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}
