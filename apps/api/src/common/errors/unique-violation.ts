import { Prisma } from '../../generated/prisma/client.js';

/**
 * For a Prisma P2002 (unique violation), the violated constraint as text so callers can
 * tell several unique indexes of one table apart; null for any other error.
 * With the pg driver adapter the index name is in `meta.driverAdapterError.cause.constraint`
 * (`index`, or `fields` for some violations); older engines put it in `meta.target`.
 */
export function uniqueViolation(err: unknown): string | null {
  if (
    !(err instanceof Prisma.PrismaClientKnownRequestError) ||
    err.code !== 'P2002'
  )
    return null;
  const meta = (err.meta ?? {}) as {
    target?: string | string[];
    driverAdapterError?: {
      cause?: { constraint?: { index?: string; fields?: string[] } };
    };
  };
  const constraint = meta.driverAdapterError?.cause?.constraint;
  const parts = [
    ...(constraint?.index ? [constraint.index] : []),
    ...(constraint?.fields ?? []),
    ...(Array.isArray(meta.target)
      ? meta.target
      : meta.target
        ? [meta.target]
        : []),
  ];
  return parts.join(',');
}
