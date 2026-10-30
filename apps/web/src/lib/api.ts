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

/** Anything with `get(name)`: `Request.headers` or `await headers()` from `next/headers`. */
export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * The visitor's IP as seen by this server: first `X-Forwarded-For` entry, else `X-Real-IP`.
 * Set IP_FORWARD_ENABLED=false when the web server is not behind a proxy that sets these
 * headers (otherwise a visitor could pick their own rate-limit bucket).
 */
export function visitorIp(headers: HeaderReader): string | undefined {
  if (process.env.IP_FORWARD_ENABLED === 'false') return undefined;
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || undefined;
}

/**
 * Headers that let the API rate limit per visitor instead of per web server: the visitor's
 * IP in `X-Forwarded-For`, vouched for with `X-Patudos-Proxy-Secret` (PROXY_SHARED_SECRET,
 * same value as the API's). Without the secret or an IP nothing is sent — the API would
 * ignore an unvouched header anyway.
 */
export function proxyHeaders(ip: string | undefined): Record<string, string> {
  const secret = process.env.PROXY_SHARED_SECRET;
  if (!secret || !ip) return {};
  return { 'x-forwarded-for': ip, 'x-patudos-proxy-secret': secret };
}

/**
 * Fetches a public endpoint and validates the response against a zod schema. `ip` is the
 * visitor's address (see proxyHeaders).
 */
export async function apiGet<T>(
  path: string,
  schema: ZodType<T>,
  opts: { ip?: string; timeoutMs?: number } = {},
): Promise<T> {
  const res = await fetch(`${apiUrl()}${path}`, {
    headers: { accept: 'application/json', ...proxyHeaders(opts.ip) },
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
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
 * POSTs JSON to a public endpoint. `ip` (the visitor's address) is forwarded with
 * proxyHeaders so the API rate limits per visitor instead of per web server.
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
    ...proxyHeaders(opts.ip),
  };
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
