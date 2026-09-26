import { Prisma } from '../../generated/prisma/client.js';
import { uniqueViolation } from './unique-violation.js';

const p2002 = (meta: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta,
  });

describe('uniqueViolation', () => {
  it('reads the index name the pg driver adapter reports', () => {
    const err = p2002({
      driverAdapterError: {
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: 'LostAlert_one_active_per_animal' },
        },
      },
    });
    expect(uniqueViolation(err)).toBe('LostAlert_one_active_per_animal');
  });

  it('reads constraint fields and the legacy meta.target', () => {
    expect(
      uniqueViolation(
        p2002({
          driverAdapterError: {
            cause: { constraint: { fields: ['ownerId', 'clientRequestId'] } },
          },
        }),
      ),
    ).toBe('ownerId,clientRequestId');
    expect(uniqueViolation(p2002({ target: ['publicSlug'] }))).toBe(
      'publicSlug',
    );
    expect(uniqueViolation(p2002({ target: 'LostAlert_publicSlug_key' }))).toBe(
      'LostAlert_publicSlug_key',
    );
    expect(uniqueViolation(p2002({}))).toBe('');
  });

  it('is null for anything that is not a P2002', () => {
    expect(uniqueViolation(new Error('boom'))).toBeNull();
    expect(
      uniqueViolation(
        new Prisma.PrismaClientKnownRequestError('not found', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      ),
    ).toBeNull();
  });
});
