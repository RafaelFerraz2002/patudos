import {
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { COMMON_ERROR_CODES } from '@patudos/shared';
import { isUUID } from 'class-validator';
import { type Request } from 'express';
import { AppError } from './errors/app-error.js';

/** Header emergency creations accept so an offline retry returns the original resource. */
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

/** Missing/empty → null; a UUID → the UUID; anything else → 422 VALIDATION_ERROR. */
export function parseIdempotencyKey(
  header: string | string[] | undefined,
): string | null {
  const raw = (Array.isArray(header) ? header[0] : header)?.trim();
  if (!raw) return null;
  if (!isUUID(raw)) {
    throw new AppError(
      COMMON_ERROR_CODES.VALIDATION_ERROR,
      HttpStatus.UNPROCESSABLE_ENTITY,
      'Idempotency-Key must be a UUID',
      [{ field: IDEMPOTENCY_HEADER, constraints: ['isUuid'] }],
    );
  }
  return raw;
}

/** The validated `Idempotency-Key` header of the request, or null when absent. */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | null =>
    parseIdempotencyKey(
      ctx.switchToHttp().getRequest<Request>().headers['idempotency-key'],
    ),
);

/** Documents the optional `Idempotency-Key` header in Swagger. */
export const ApiIdempotencyKey = () =>
  ApiHeader({
    name: IDEMPOTENCY_HEADER,
    required: false,
    description: 'UUID; replays return the original resource',
  });
