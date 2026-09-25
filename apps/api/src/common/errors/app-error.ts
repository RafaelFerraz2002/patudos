import { HttpException, type HttpStatus } from '@nestjs/common';

/**
 * Domain error with a stable `code` clients can translate.
 * Prefer this over Nest's built-in exceptions inside services.
 */
export class AppError extends HttpException {
  readonly code: string;
  readonly details?: unknown;

  constructor(
    code: string,
    status: HttpStatus | number,
    message: string,
    details?: unknown,
  ) {
    super({ statusCode: status, code, message, details }, status);
    this.code = code;
    this.details = details;
  }
}
