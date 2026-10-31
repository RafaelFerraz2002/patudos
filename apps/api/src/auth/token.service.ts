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
  /** Session epoch (decision 269): the `tv` claim and the refresh token's version. */
  tokenVersion: number;
}

/**
 * Access tokens are short-lived JWTs. Refresh tokens are opaque, stored hashed, and rotate on
 * every use; presenting an already-rotated token revokes its whole family (theft detection),
 * except a retry inside a short grace window whose replacement was never used (a lost response).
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
   * exactly one wins (the loser gets 401). Presenting a rotated token again within
   * REFRESH_REUSE_GRACE_SECONDS of its rotation is a lost response being retried: if its
   * replacement was never used, that replacement is revoked and a fresh one is issued on the
   * same family (200). If the replacement was already used, or the window has passed, reuse is
   * theft and revokes the family (PLAN.md §8 decision 42).
   */
  async rotate(
    refreshToken: string,
  ): Promise<{ userId: string; tokens: AuthTokens }> {
    const tokenHash = hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, role: true, status: true, tokenVersion: true },
        },
      },
    });
    if (!stored || stored.expiresAt < new Date()) throw invalidRefresh();
    // Issued before every session was revoked (a refresh that committed after "revoke all"
    // scanned the rows): never rotates, whatever its own state (decision 269).
    if (stored.tokenVersion !== stored.user.tokenVersion)
      throw invalidRefresh();
    if (stored.revokedAt || stored.replacedById) {
      return this.retryLostRotation(stored);
    }
    if (stored.user.status === 'SUSPENDED') throw accountSuspended();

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

  /**
   * Ends every session of the user (decision 269): bumps User.tokenVersion, so access tokens
   * already issued stop working at once (the guard compares the `tv` claim) and refresh tokens
   * issued before the bump never rotate, and revokes the refresh tokens. It also drops the
   * user's push devices: a phone whose session ended (perhaps an intruder's, the reason for a
   * password reset) must not keep showing chat previews and alerts on its lock screen; the
   * user's own phone registers again on the next sign-in. Pass the transaction when it must
   * commit together with another change (the Google link, a password reset).
   */
  async revokeAllForUser(
    userId: string,
    db: Pick<
      Prisma.TransactionClient,
      'user' | 'refreshToken' | 'device'
    > = this.prisma,
  ): Promise<void> {
    await db.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
      select: { id: true },
    });
    await db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await db.device.deleteMany({ where: { userId } });
  }

  private async issueWith(
    db: Pick<Prisma.TransactionClient, 'refreshToken'>,
    user: TokenUser,
    familyId: string,
  ): Promise<{ id: string; tokens: AuthTokens }> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      tv: user.tokenVersion,
    };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: this.accessTtl,
    });
    const refreshToken = randomBytes(32).toString('base64url');
    const row = await db.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenVersion: user.tokenVersion,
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
   * A token that was already rotated or revoked. Rotated within the grace window and its
   * replacement never used → the client lost the response: revoke that replacement (nobody
   * has it, or whoever has it is not the client) and issue a fresh token on the same family.
   * The replacement already used (rotated) → a single-flight client never goes back to the old
   * token, so it is reuse: revoke the whole family, then 401. The replacement revoked without
   * being used (a concurrent retry won, or a logout) → 401 only. Outside the window, or a
   * token that was revoked rather than rotated → reuse: revoke the family, then 401.
   */
  private async retryLostRotation(stored: {
    id: string;
    familyId: string;
    revokedAt: Date | null;
    replacedById: string | null;
    user: TokenUser & { status: string };
  }): Promise<{ userId: string; tokens: AuthTokens }> {
    const replacedById = stored.replacedById;
    if (!replacedById || !this.withinGrace(stored.revokedAt)) {
      return this.rejectReuse(stored);
    }
    if (stored.user.status === 'SUSPENDED') throw accountSuspended();
    const tokens = await this.prisma.$transaction(async (tx) => {
      const unused = await tx.refreshToken.updateMany({
        where: { id: replacedById, revokedAt: null, replacedById: null },
        data: { revokedAt: new Date() },
      });
      if (unused.count !== 1) return null;
      const issued = await this.issueWith(tx, stored.user, stored.familyId);
      // The old token now points at the fresh one (a second lost response is recoverable too);
      // the abandoned replacement keeps replacedById null, so presenting it revokes the family.
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { replacedById: issued.id },
      });
      return issued.tokens;
    });
    if (!tokens) {
      const successor = await this.prisma.refreshToken.findUnique({
        where: { id: replacedById },
        select: { replacedById: true },
      });
      if (successor?.replacedById) await this.revokeFamily(stored.familyId);
      throw invalidRefresh();
    }
    return { userId: stored.user.id, tokens };
  }

  /**
   * Final refusal of a token that was already rotated or revoked. Just rotated (within the
   * grace window) → 401 only (a concurrent refresh lost the race on the same token);
   * otherwise someone else has it → revoke the whole family, then 401.
   */
  private async rejectReuse(stored: {
    familyId: string;
    revokedAt: Date | null;
    replacedById: string | null;
  }): Promise<never> {
    const justRotated =
      stored.replacedById !== null && this.withinGrace(stored.revokedAt);
    if (!justRotated) await this.revokeFamily(stored.familyId);
    throw invalidRefresh();
  }

  private withinGrace(rotatedAt: Date | null): boolean {
    return (
      rotatedAt !== null &&
      Date.now() - rotatedAt.getTime() <= this.reuseGraceMs
    );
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

function accountSuspended() {
  return new AppError(
    AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
    HttpStatus.FORBIDDEN,
    'Account suspended',
  );
}

function invalidRefresh() {
  return new AppError(
    AUTH_ERROR_CODES.INVALID_REFRESH_TOKEN,
    HttpStatus.UNAUTHORIZED,
    'Invalid refresh token',
  );
}
