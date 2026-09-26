import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AUTH_ERROR_CODES, type AuthTokens } from '@patudos/shared';
import { type AccessTokenPayload } from '../common/auth/auth-user.js';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import { type UserRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface TokenUser {
  id: string;
  role: UserRole;
}

/**
 * Access tokens are short-lived JWTs. Refresh tokens are opaque, stored hashed, and rotate on
 * every use; presenting an already-rotated token revokes its whole family (theft detection).
 */
@Injectable()
export class TokenService {
  private readonly accessTtl: number;
  private readonly refreshTtlMs: number;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.accessTtl = config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    this.refreshTtlMs =
      config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) *
      24 *
      60 *
      60 *
      1000;
  }

  async issue(
    user: TokenUser,
    familyId: string = randomUUID(),
  ): Promise<AuthTokens> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: this.accessTtl,
    });
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
      },
    });
    return { accessToken, accessExpiresIn: this.accessTtl, refreshToken };
  }

  /** Validates and rotates a refresh token. Returns the user it belongs to and the new tokens. */
  async rotate(
    refreshToken: string,
  ): Promise<{ userId: string; tokens: AuthTokens }> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { id: true, role: true, status: true } } },
    });
    if (!stored || stored.expiresAt < new Date()) throw invalidRefresh();

    if (stored.revokedAt || stored.replacedById) {
      // Reuse of a rotated token: someone else has it. Kill the whole family.
      await this.revokeFamily(stored.familyId);
      throw invalidRefresh();
    }
    if (stored.user.status === 'SUSPENDED') {
      throw new AppError(
        AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
        HttpStatus.FORBIDDEN,
        'Account suspended',
      );
    }

    const tokens = await this.issue(stored.user, stored.familyId);
    const replacement = await this.prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(tokens.refreshToken) },
      select: { id: true },
    });
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(), replacedById: replacement.id },
    });
    return { userId: stored.user.id, tokens };
  }

  /** Logout: revokes the family the token belongs to. Silent if the token is unknown. */
  /** User a refresh token was issued to (revoked or expired included), or null if unknown. */
  async ownerOf(refreshToken: string): Promise<string | null> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      select: { userId: true },
    });
    return stored?.userId ?? null;
  }

  async revokeByToken(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      select: { familyId: true },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function invalidRefresh() {
  return new AppError(
    AUTH_ERROR_CODES.INVALID_REFRESH_TOKEN,
    HttpStatus.UNAUTHORIZED,
    'Invalid refresh token',
  );
}
