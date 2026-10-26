import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AUTH_ERROR_CODES, type AuthTokens } from '@patudos/shared';
import { type AccessTokenPayload } from '../common/auth/auth-user.js';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import { type Prisma } from '../generated/prisma/client.js';
import { type UserRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface TokenUser {
  id: string;
  role: UserRole;
}

/**
 * Access tokens are short-lived JWTs. Refresh tokens are opaque, stored hashed, and rotate on
 * every use; presenting an already-rotated token (past a short grace window) revokes its whole
 * family (theft detection).
 */
@Injectable()
export class TokenService {
  private readonly accessTtl: number;
  private readonly refreshTtlMs: number;
  private readonly reuseGraceMs: number;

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
    this.reuseGraceMs =
      config.get('REFRESH_REUSE_GRACE_SECONDS', { infer: true }) * 1000;
  }

  async issue(
    user: TokenUser,
    familyId: string = randomUUID(),
  ): Promise<AuthTokens> {
    const { tokens } = await this.issueWith(this.prisma, user, familyId);
    return tokens;
  }

  /**
   * Validates and rotates a refresh token. Returns the user it belongs to and the new tokens.
   *
   * The old token is claimed with a conditional update (`revokedAt` and `replacedById` still
   * null) before the new one is issued, so of two concurrent refreshes with the same token
   * exactly one wins. Presenting a rotated token again answers 401; within
   * REFRESH_REUSE_GRACE_SECONDS of its rotation (a lost response retried, a parallel refresh)
   * the family stays alive, later it is revoked (theft detection, PLAN.md §8 decision 42).
   */
  async rotate(
    refreshToken: string,
  ): Promise<{ userId: string; tokens: AuthTokens }> {
    const tokenHash = hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, role: true, status: true } } },
    });
    if (!stored || stored.expiresAt < new Date()) throw invalidRefresh();
    if (stored.revokedAt || stored.replacedById) {
      return this.rejectReuse(stored);
    }
    if (stored.user.status === 'SUSPENDED') {
      throw new AppError(
        AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
        HttpStatus.FORBIDDEN,
        'Account suspended',
      );
    }

    const tokens = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null, replacedById: null },
        data: { revokedAt: new Date() },
      });
      if (claimed.count !== 1) return null;
      const issued = await this.issueWith(tx, stored.user, stored.familyId);
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { replacedById: issued.id },
      });
      return issued.tokens;
    });
    if (!tokens) {
      // Lost the race: another request rotated (or logged out) this token in the meantime.
      const current = await this.prisma.refreshToken.findUnique({
        where: { tokenHash },
        select: { familyId: true, revokedAt: true, replacedById: true },
      });
      if (!current) throw invalidRefresh();
      return this.rejectReuse(current);
    }
    return { userId: stored.user.id, tokens };
  }

  /** User a refresh token was issued to (revoked or expired included), or null if unknown. */
  async ownerOf(refreshToken: string): Promise<string | null> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      select: { userId: true },
    });
    return stored?.userId ?? null;
  }

  /** Logout: revokes the family the token belongs to. Silent if the token is unknown. */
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

  private async issueWith(
    db: Pick<Prisma.TransactionClient, 'refreshToken'>,
    user: TokenUser,
    familyId: string,
  ): Promise<{ id: string; tokens: AuthTokens }> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: this.accessTtl,
    });
    const refreshToken = randomBytes(32).toString('base64url');
    const row = await db.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
      },
      select: { id: true },
    });
    return {
      id: row.id,
      tokens: { accessToken, accessExpiresIn: this.accessTtl, refreshToken },
    };
  }

  /**
   * A token that was already rotated or revoked. Just rotated (within the grace window) → 401
   * only; otherwise someone else has it → revoke the whole family, then 401.
   */
  private async rejectReuse(stored: {
    familyId: string;
    revokedAt: Date | null;
    replacedById: string | null;
  }): Promise<never> {
    const justRotated =
      stored.replacedById !== null &&
      stored.revokedAt !== null &&
      Date.now() - stored.revokedAt.getTime() <= this.reuseGraceMs;
    if (!justRotated) await this.revokeFamily(stored.familyId);
    throw invalidRefresh();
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
