import { HttpException, HttpStatus } from '@nestjs/common';
import { type ApiError, COMMON_ERROR_CODES } from '@patudos/shared';

const DEFAULT_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: COMMON_ERROR_CODES.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: COMMON_ERROR_CODES.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: COMMON_ERROR_CODES.NOT_FOUND,
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: COMMON_ERROR_CODES.VALIDATION_ERROR,
  [HttpStatus.TOO_MANY_REQUESTS]: COMMON_ERROR_CODES.RATE_LIMITED,
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

/** Normalises anything thrown inside a request into the public error shape. */
export function toApiError(exception: unknown): ApiError {
  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    const fallbackCode = DEFAULT_CODES[statusCode] ?? `HTTP_${statusCode}`;

    if (typeof response === 'string') {
      return { statusCode, code: fallbackCode, message: response };
    }
    const body = response as Record<string, unknown>;
    const message = Array.isArray(body.message)
      ? body.message.join('; ')
      : typeof body.message === 'string'
        ? body.message
        : exception.message;
    const result: ApiError = {
      statusCode,
      code: typeof body.code === 'string' ? body.code : fallbackCode,
      message,
    };
    if (body.details !== undefined) result.details = body.details;
    return result;
  }

  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: COMMON_ERROR_CODES.INTERNAL_ERROR,
    message: 'Internal server error',
  };
}
