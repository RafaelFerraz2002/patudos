import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppError } from './app-error.js';
import { toApiError } from './to-api-error.js';

describe('toApiError', () => {
  it('keeps the code and details of an AppError', () => {
    const err = new AppError('ANIMAL_NOT_FOUND', 404, 'Animal not found', {
      id: '1',
    });
    expect(toApiError(err)).toEqual({
      statusCode: 404,
      code: 'ANIMAL_NOT_FOUND',
      message: 'Animal not found',
      details: { id: '1' },
    });
  });

  it('maps built-in Nest exceptions to default codes', () => {
    expect(toApiError(new NotFoundException()).code).toBe('NOT_FOUND');
    expect(toApiError(new ForbiddenException('nope')).code).toBe('FORBIDDEN');
  });

  it('hides unknown errors behind a generic 500', () => {
    const result = toApiError(new Error('db password is hunter2'));
    expect(result).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  });
});
