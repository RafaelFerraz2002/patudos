import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUTH_ERROR_CODES } from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import {
  type AuthResponseDto,
  type RegisterDto,
  type ResetPasswordDto,
} from './dto/auth.dto.js';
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
    if (user.status === 'SUSPENDED') {
      throw new AppError(
        AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
        HttpStatus.FORBIDDEN,
        'Account suspended',
      );
    }
    return {
      user: this.users.toPrivateDto(user),
      tokens: await this.tokens.issue(user),
    };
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
      return true;
    });
    if (!applied) throw invalidResetCode();
    await this.tokens.revokeAllForUser(user.id);
  }
}

function invalidResetCode() {
  return new AppError(
    AUTH_ERROR_CODES.INVALID_RESET_CODE,
    HttpStatus.BAD_REQUEST,
    'Invalid or expired code',
  );
}
