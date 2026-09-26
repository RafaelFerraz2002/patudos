import { apiErrorSchema } from '@patudos/shared';
import type { ZodType } from 'zod';

/** Internal URL of the API (server-side only; the browser never talks to it directly). */
export function apiUrl(): string {
  return process.env.API_URL ?? 'http://localhost:3000';
}

export class ApiRequestError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  /** The `{ statusCode, code, message, details? }` body the API itself would send. */
  toJSON() {
    return {
      statusCode: this.statusCode,
      code: this.code,
      message: this.message,
      ...(this.details === undefined ? {} : { details: this.details }),
    };
  }
}

async function toApiError(res: Response): Promise<ApiRequestError> {
  const json: unknown = await res.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(json);
  return parsed.success
    ? new ApiRequestError(
        parsed.data.statusCode,
        parsed.data.code,
        parsed.data.message,
        parsed.data.details,
      )
    : new ApiRequestError(res.status, 'UNKNOWN', res.statusText);
}

/** Fetches a public endpoint and validates the response against a zod schema. */
export async function apiGet<T>(path: string, schema: ZodType<T>, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiUrl()}${path}`, {
    ...init,
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw await toApiError(res);
  return schema.parse(await res.json());
}

export interface ApiPostResult<T> {
  status: number;
  /** undefined for bodiless answers (204). */
  data: T | undefined;
}

/**
 * POSTs JSON to a public endpoint. `ip` (the visitor's address) is forwarded as
 * `X-Forwarded-For` so the API rate limits per visitor instead of per web server.
 * Non-2xx answers throw `ApiRequestError` (with the API's `details`).
 */
export async function apiPost<T>(
  path: string,
  body: unknown,
  opts: { ip?: string } = {},
  schema?: ZodType<T>,
): Promise<ApiPostResult<T>> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
  };
  if (opts.ip) headers['x-forwarded-for'] = opts.ip;
  const res = await fetch(`${apiUrl()}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return { status: res.status, data: undefined };
  const json: unknown = await res.json();
  return { status: res.status, data: schema ? schema.parse(json) : (json as T) };
}
