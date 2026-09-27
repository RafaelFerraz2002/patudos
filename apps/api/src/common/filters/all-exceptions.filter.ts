import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  Logger,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { type Response } from 'express';
import { toApiError } from '../errors/to-api-error.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const body = toApiError(exception);

    if (body.statusCode >= 500) {
      // Only unexpected failures go to Sentry (a no-op when SENTRY_DSN is unset); 4xx are client errors.
      Sentry.captureException(exception);
      this.logger.error(
        exception instanceof Error
          ? (exception.stack ?? exception.message)
          : exception,
      );
    }

    response.status(body.statusCode).json(body);
  }
}
