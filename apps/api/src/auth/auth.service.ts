import { randomInt } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AUTH_ERROR_CODES,
  COMMON_ERROR_CODES,
  displayNameFromGoogle,
} from '@patudos/shared';
import { afterResponse } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { type Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type DeleteMeDto } from '../users/dto/user.dto.js';
import { UsersService } from '../users/users.service.js';
import {
  type AuthResponseDto,
  type GoogleSignInDto,
  type RegisterDto,
  type ResetPasswordDto,
} from './dto/auth.dto.js';
import {
  GOOGLE_ID_TOKEN_VERIFIER,
  type GoogleClaims,
  type GoogleIdTokenVerifier,
} from './google/google-id-token.verifier.js';
import { decideGoogleSignIn } from './google/google-sign-in.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

const RESET_MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly resetTtlMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    config: ConfigService<Env, true>,
    @Inject(GOOGLE_ID_TOKEN_VERIFIER)
    private readonly google: GoogleIdTokenVerifier | null,
  ) {
    this.resetTtlMinutes = config.get('PASSWORD_RESET_TTL_MINUTES', {
      infer: true,
    });
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    if (existing)
      throw new AppError(
        AUTH_ERROR_CODES.EMAIL_TAKEN,
        HttpStatus.CONFLICT,
        'Email already registered',
      );

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash: await this.passwords.hash(dto.password),
        displayName: dto.displayName,
        locale: dto.locale ?? 'pt-PT',
        termsAcceptedAt: new Date(),
        termsVersion: dto.termsVersion,
      },
      include: this.users.privateInclude,
    });
    return {
      user: this.users.toPrivateDto(user),
      tokens: await this.tokens.issue(user),
    };
  }

  async login(email: string, password: string): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: this.users.privateInclude,
    });
    // Same error for unknown email, wrong password and an account without one (Google only,
    // decision 242) — which, like an unknown email, answers without hashing anything.
    if (
      !user ||
      !user.passwordHash ||
      !(await this.passwords.verify(user.passwordHash, password))
    ) {
      throw new AppError(
        AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        HttpStatus.UNAUTHORIZED,
        'Invalid email or password',
      );
    }
    assertNotSuspended(user);
    return {
      user: this.users.toPrivateDto(user),
      tokens: await this.tokens.issue(user),
    };
  }

  /** Whether the optional sign-in methods are on (`GET /auth/providers`, decision 234). */
  providers(): { google: boolean } {
    return { google: this.google !== null };
  }

  /**
   * Verifies a Google ID token (404 when Google is off, 401 when the token does not pass) and
   * returns its claims. Also used to confirm account deletion (decision 243).
   */
  async verifyGoogleToken(idToken: string): Promise<GoogleClaims> {
    if (!this.google) throw googleSignInDisabled();
    return this.google.verify(idToken);
  }

  /**
   * `POST /auth/google` (decisions 233–254, order of decision 240): verify the token, then sign
   * in the identity's user, link the account with the same email, or create one. Two taps or
   * a concurrent registration of the email hit a unique index (P2002): resolved once more, the
   * second request ends up signing in or linking.
   */
  async signInWithGoogle(dto: GoogleSignInDto): Promise<AuthResponseDto> {
    const claims = await this.verifyGoogleToken(dto.idToken);
    let user: PrivateUserRow;
    try {
      user = await this.resolveGoogleUser(claims, dto);
    } catch (err) {
      if (uniqueViolation(err) === null) throw err;
      user = await this.resolveGoogleUser(claims, dto);
    }
    return {
      user: this.users.toPrivateDto(user),
      tokens: await this.tokens.issue(user),
    };
  }

  /**
   * `DELETE /me` confirmation (decision 243): exactly one of the password (none on a
   * Google-only account → WRONG_PASSWORD, like a wrong one) or a Google ID token whose `sub`
   * is the account's linked Google identity.
   */
  async confirmIdentity(userId: string, dto: DeleteMeDto): Promise<void> {
    const withPassword = dto.password !== undefined;
    if (withPassword === (dto.googleIdToken !== undefined)) {
      throw new AppError(
        COMMON_ERROR_CODES.VALIDATION_ERROR,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Validation failed',
        [{ field: 'password', constraints: ['exactlyOne'] }],
      );
    }
    if (withPassword) {
      const row = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { passwordHash: true },
      });
      if (
        !row.passwordHash ||
        !(await this.passwords.verify(row.passwordHash, dto.password!))
      ) {
        throw new AppError(
          AUTH_ERROR_CODES.WRONG_PASSWORD,
          HttpStatus.UNAUTHORIZED,
          'Wrong password',
        );
      }
      return;
    }
    const claims = await this.verifyGoogleToken(dto.googleIdToken!);
    const identity = await this.prisma.authIdentity.findUnique({
      where: { userId_provider: { userId, provider: 'GOOGLE' } },
      select: { subject: true },
    });
    if (identity?.subject !== claims.sub) {
      throw new AppError(
        AUTH_ERROR_CODES.GOOGLE_ACCOUNT_MISMATCH,
        HttpStatus.UNAUTHORIZED,
        'Not the Google account linked to this account',
      );
    }
  }

  private async resolveGoogleUser(
    claims: GoogleClaims,
    dto: GoogleSignInDto,
  ): Promise<PrivateUserRow> {
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'GOOGLE', subject: claims.sub } },
      select: {
        userId: true,
        user: { include: this.users.privateInclude },
      },
    });
    const byEmail = identity
      ? null
      : await this.prisma.user.findUnique({
          where: { email: claims.email },
          select: {
            id: true,
            status: true,
            identities: {
              where: { provider: 'GOOGLE' },
              select: { subject: true },
            },
          },
        });
    const decision = decideGoogleSignIn({
      claims,
      byIdentity: identity,
      byEmail: byEmail && {
        userId: byEmail.id,
        googleSubject: byEmail.identities[0]?.subject ?? null,
      },
      termsVersion: dto.termsVersion,
    });

    switch (decision.kind) {
      case 'error':
        throw googleSignInError(decision.code);
      case 'login':
        assertNotSuspended(identity!.user);
        return identity!.user;
      case 'link':
        // A suspended account never gains an identity (decision 240).
        assertNotSuspended(byEmail!);
        return this.linkGoogle(decision.userId, claims.sub);
      case 'create':
        return this.prisma.user.create({
          data: {
            email: claims.email,
            passwordHash: null,
            displayName:
              dto.displayName ??
              displayNameFromGoogle(claims.name, claims.email),
            locale: dto.locale ?? 'pt-PT',
            termsAcceptedAt: new Date(),
            termsVersion: decision.termsVersion,
            identities: { create: { provider: 'GOOGLE', subject: claims.sub } },
          },
          include: this.users.privateInclude,
        });
    }
  }

  /**
   * Links Google to the account with its email (decision 265). Registration never verifies the
   * email, so a password already there may belong to whoever registered someone else's address
   * (pre-account hijacking): Google has just proven control of the inbox, so in the same
   * transaction the password and open reset codes go, every session ends (refresh tokens and
   * the access tokens already issued, decision 269) and the account's push devices are dropped
   * (this phone registers again after signing in). The owner can set a new password with
   * "forgot password"; an email says so.
   */
  private async linkGoogle(
    userId: string,
    subject: string,
  ): Promise<PrivateUserRow> {
    const now = new Date();
    const user = await this.prisma.$transaction(async (tx) => {
      // Ends the access tokens already issued too, not only the refresh tokens (decision 269):
      // otherwise the squatter's phone could register its push device again right away.
      await this.tokens.revokeAllForUser(userId, tx);
      await tx.passwordResetCode.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      });
      await tx.device.deleteMany({ where: { userId } });
      return tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: null,
          identities: { create: { provider: 'GOOGLE', subject } },
        },
        include: this.users.privateInclude,
      });
    });
    afterResponse('google link notice', () =>
      this.mail.sendGoogleLinked(user.email, user.locale),
    );
    return user;
  }

  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    const { userId, tokens } = await this.tokens.rotate(refreshToken);
    const user = await this.users.getPrivate(userId);
    return { user, tokens };
  }

  /**
   * Revokes the refresh token's family and, with `expoPushToken`, removes that device from the
   * token's user (never someone else's). A token already revoked or expired still identifies
   * its user: the app's forced sign-out (refresh rejected) sends it too.
   */
  async logout(refreshToken: string, expoPushToken?: string): Promise<void> {
    const userId = await this.tokens.ownerOf(refreshToken);
    await this.tokens.revokeByToken(refreshToken);
    if (userId && expoPushToken) {
      await this.prisma.device.deleteMany({ where: { expoPushToken, userId } });
    }
  }

  /** Always resolves, so the endpoint cannot be used to discover which emails exist. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, locale: true },
    });
    if (!user) return;

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.prisma.$transaction([
      this.prisma.passwordResetCode.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetCode.create({
        data: {
          userId: user.id,
          codeHash: await this.passwords.hash(code),
          expiresAt: new Date(Date.now() + this.resetTtlMinutes * 60_000),
        },
      }),
    ]);
    try {
      await this.mail.sendPasswordResetCode(
        email,
        code,
        this.resetTtlMinutes,
        user.locale,
      );
    } catch (err) {
      this.logger.error(
        `could not send reset email: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    const reset = user
      ? await this.prisma.passwordResetCode.findFirst({
          where: {
            userId: user.id,
            usedAt: null,
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    if (!user || !reset) throw invalidResetCode();

    // Reserve the attempt before the (slow) hash check, so parallel guesses cannot all read
    // the same `attempts` and get past the limit (audit CODE-08).
    const reserved = await this.prisma.passwordResetCode.updateMany({
      where: {
        id: reset.id,
        usedAt: null,
        attempts: { lt: RESET_MAX_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });
    if (reserved.count !== 1) throw invalidResetCode();
    if (!(await this.passwords.verify(reset.codeHash, dto.code)))
      throw invalidResetCode();

    const passwordHash = await this.passwords.hash(dto.newPassword);
    const applied = await this.prisma.$transaction(async (tx) => {
      // Single use, also under concurrency: only one request can mark the code as used.
      const claimed = await tx.passwordResetCode.updateMany({
        where: { id: reset.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) return false;
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      // Every session ends with the new password, access tokens included (decision 269).
      await this.tokens.revokeAllForUser(user.id, tx);
      return true;
    });
    if (!applied) throw invalidResetCode();
  }
}

type PrivateUserRow = Parameters<UsersService['toPrivateDto']>[0];

function assertNotSuspended(user: { status: string }): void {
  if (user.status === 'SUSPENDED') {
    throw new AppError(
      AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
      HttpStatus.FORBIDDEN,
      'Account suspended',
    );
  }
}

export function googleSignInDisabled(): AppError {
  // 404, not 503: this server's configuration, not a transient failure (decision 234).
  return new AppError(
    AUTH_ERROR_CODES.GOOGLE_SIGN_IN_DISABLED,
    HttpStatus.NOT_FOUND,
    'Google sign-in is not enabled on this server',
  );
}

const GOOGLE_SIGN_IN_ERRORS = {
  GOOGLE_ACCOUNT_CONFLICT: [
    HttpStatus.CONFLICT,
    'This account is already linked to another Google account',
  ],
  GOOGLE_LINK_REQUIRES_PASSWORD: [
    HttpStatus.CONFLICT,
    'An account with this email exists; sign in with its password',
  ],
  GOOGLE_EMAIL_UNVERIFIED: [
    HttpStatus.FORBIDDEN,
    'The Google account email is not verified',
  ],
  TERMS_REQUIRED: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'A new account needs termsVersion',
  ],
} as const;

function googleSignInError(code: keyof typeof GOOGLE_SIGN_IN_ERRORS): AppError {
  const [status, message] = GOOGLE_SIGN_IN_ERRORS[code];
  return new AppError(code, status, message);
}

function invalidResetCode() {
  return new AppError(
    AUTH_ERROR_CODES.INVALID_RESET_CODE,
    HttpStatus.BAD_REQUEST,
    'Invalid or expired code',
  );
}
