import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { COMMON_ERROR_CODES } from '@patudos/shared';
import { type Request } from 'express';
import { type UserRole } from '../../generated/prisma/enums.js';
import { AppError } from '../errors/app-error.js';
import { type AuthUser } from './auth-user.js';
import { ROLES_KEY } from './roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!roles?.length) return true;
    const { user } = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    if (!user || !roles.includes(user.role)) {
      throw new AppError(
        COMMON_ERROR_CODES.FORBIDDEN,
        HttpStatus.FORBIDDEN,
        'Insufficient role',
      );
    }
    return true;
  }
}
