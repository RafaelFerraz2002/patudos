import {
  ALERT_ERROR_CODES,
  COMMON_ERROR_CODES,
  publicSightingCreatedSchema,
} from '@patudos/shared';
import type { ZodType } from 'zod';
import { apiPost, ApiRequestError, visitorIp } from './api';

function validationError(details: { field: string; constraints: string[] }[]) {
  return Response.json(
    { statusCode: 422, code: 'VALIDATION_ERROR', message: 'Validation failed', details },
    { status: 422 },
  );
}

/**
 * Zod refines whose message is an API error code (`seenAt` bounds, an anonymous find without a
 * way back): answered with that code,
 * like the API would, so the form shows the same message whichever side caught it.
 */
const CODED_ISSUES = new Set<string>([
  ALERT_ERROR_CODES.SEEN_AT_IN_FUTURE,
  ALERT_ERROR_CODES.SEEN_AT_BEFORE_LOSS,
  COMMON_ERROR_CODES.CONTACT_REQUIRED,
]);

/**
 * Shared body of the anonymous form route handlers: validate with the shared zod schema,
 * forward to the API with the visitor's IP, and pass the API's status and body through.
 * `responseSchema` validates the API's 2xx body (default: `{ id }`, what every public form
 * creation answers).
 */
export async function forwardPublicPost(
  request: Request,
  apiPath: string,
  schema: ZodType,
  responseSchema: ZodType = publicSightingCreatedSchema,
): Promise<Response> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return validationError([{ field: 'body', constraints: ['Invalid JSON'] }]);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const { issues } = parsed.error;
    if (issues.every((issue) => CODED_ISSUES.has(issue.message))) {
      const code = issues[0]!.message;
      return Response.json({ statusCode: 422, code, message: code }, { status: 422 });
    }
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
      { ip: visitorIp(request.headers) },
      responseSchema,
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
