import {
  HttpStatus,
  ValidationPipe,
  type ValidationError,
} from '@nestjs/common';
import { COMMON_ERROR_CODES, type ValidationIssue } from '@patudos/shared';
import { AppError } from '../errors/app-error.js';

function flatten(errors: ValidationError[], parent = ''): ValidationIssue[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own: ValidationIssue[] = e.constraints
      ? [{ field, constraints: Object.values(e.constraints) }]
      : [];
    return [...own, ...flatten(e.children ?? [], field)];
  });
}

/** Strips unknown properties, transforms primitives and reports errors per field. */
export function createValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: false,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
    stopAtFirstError: false,
    exceptionFactory: (errors) =>
      new AppError(
        COMMON_ERROR_CODES.VALIDATION_ERROR,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Validation failed',
        flatten(errors),
      ),
  });
}
