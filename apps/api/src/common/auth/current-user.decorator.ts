import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { type Request } from 'express';
import { type AuthUser } from './auth-user.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!req.user)
      throw new Error('CurrentUser used on a route without JwtAuthGuard');
    return req.user;
  },
);

/** Same as CurrentUser but returns null on public routes when no token was sent. */
export const OptionalUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | null => {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    return req.user ?? null;
  },
);
