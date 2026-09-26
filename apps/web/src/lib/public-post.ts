import { publicSightingCreatedSchema } from '@patudos/shared';
import type { ZodType } from 'zod';
import { apiPost, ApiRequestError } from './api';

/**
 * The visitor's IP as seen by the web server: first `X-Forwarded-For` entry, else
 * `X-Real-IP`. Set IP_FORWARD_ENABLED=false when the web server is not behind a proxy that
 * sets these headers (otherwise a visitor could pick their own rate-limit bucket).
 */
export function clientIp(request: Request): string | undefined {
  if (process.env.IP_FORWARD_ENABLED === 'false') return undefined;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || undefined;
}

function validationError(details: { field: string; constraints: string[] }[]) {
  return Response.json(
    { statusCode: 422, code: 'VALIDATION_ERROR', message: 'Validation failed', details },
    { status: 422 },
  );
}

/**
 * Shared body of the anonymous form route handlers: validate with the shared zod schema,
 * forward to the API with the visitor's IP, and pass the API's status and body through.
 */
export async function forwardPublicPost(
  request: Request,
  apiPath: string,
  schema: ZodType,
): Promise<Response> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return validationError([{ field: 'body', constraints: ['Invalid JSON'] }]);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const byField = new Map<string, string[]>();
    for (const issue of parsed.error.issues) {
      const field = issue.path.join('.') || 'body';
      byField.set(field, [...(byField.get(field) ?? []), issue.message]);
    }
    return validationError([...byField].map(([field, constraints]) => ({ field, constraints })));
  }

  try {
    const { status, data } = await apiPost(
      apiPath,
      parsed.data,
      { ip: clientIp(request) },
      publicSightingCreatedSchema,
    );
    return data === undefined ? new Response(null, { status }) : Response.json(data, { status });
  } catch (err) {
    if (err instanceof ApiRequestError && err.code !== 'UNKNOWN') {
      return Response.json(err.toJSON(), { status: err.statusCode });
    }
    return Response.json(
      { statusCode: 502, code: 'UPSTREAM', message: 'The API could not be reached' },
      { status: 502 },
    );
  }
}
