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
 * Reads and validates a route handler's JSON body with a shared zod schema. On failure the
 * `response` is the 422 the API would send (`VALIDATION_ERROR` with field details, or the coded
 * error of CODED_ISSUES).
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return {
      ok: false,
      response: validationError([{ field: 'body', constraints: ['Invalid JSON'] }]),
    };
  }

  const parsed = schema.safeParse(json);
  if (parsed.success) return { ok: true, data: parsed.data };
  const { issues } = parsed.error;
  if (issues.every((issue) => CODED_ISSUES.has(issue.message))) {
    const code = issues[0]!.message;
    return {
      ok: false,
      response: Response.json({ statusCode: 422, code, message: code }, { status: 422 }),
    };
  }
  const byField = new Map<string, string[]>();
  for (const issue of issues) {
    const field = issue.path.join('.') || 'body';
    byField.set(field, [...(byField.get(field) ?? []), issue.message]);
  }
  return {
    ok: false,
    response: validationError([...byField].map(([field, constraints]) => ({ field, constraints }))),
  };
}

/**
 * What a route handler answers when the API call threw: the API's own error (status and body)
 * as it came, or 502 UPSTREAM when the API could not be reached or answered something unexpected.
 */
export function upstreamErrorResponse(err: unknown): Response {
  if (err instanceof ApiRequestError && err.code !== 'UNKNOWN') {
    return Response.json(err.toJSON(), { status: err.statusCode });
  }
  return Response.json(
    { statusCode: 502, code: 'UPSTREAM', message: 'The API could not be reached' },
    { status: 502 },
  );
}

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
  const body = await parseJsonBody(request, schema);
  if (!body.ok) return body.response;

  try {
    const { status, data } = await apiPost(
      apiPath,
      body.data,
      { ip: visitorIp(request.headers) },
      responseSchema,
    );
    return data === undefined ? new Response(null, { status }) : Response.json(data, { status });
  } catch (err) {
    return upstreamErrorResponse(err);
  }
}
