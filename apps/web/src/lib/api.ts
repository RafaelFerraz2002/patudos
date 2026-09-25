import { apiErrorSchema } from '@patudos/shared';
import type { ZodType } from 'zod';

/** Internal URL of the API (server-side only; the browser never talks to it directly). */
const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export class ApiRequestError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Fetches a public endpoint and validates the response against a zod schema. */
export async function apiGet<T>(path: string, schema: ZodType<T>, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { accept: 'application/json' },
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    const err = parsed.success
      ? parsed.data
      : { statusCode: res.status, code: 'UNKNOWN', message: res.statusText };
    throw new ApiRequestError(err.statusCode, err.code, err.message);
  }
  return schema.parse(json);
}
