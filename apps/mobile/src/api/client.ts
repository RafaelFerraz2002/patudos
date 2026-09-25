import { type ApiError, apiErrorSchema, COMMON_ERROR_CODES } from '@patudos/shared';
import { Platform } from 'react-native';
import { type ZodType } from 'zod';

const DEFAULT_TIMEOUT_MS = 15_000;

export function getApiBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  // Android emulator reaches the host machine through 10.0.2.2.
  return Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(error: ApiError) {
    super(error.message);
    this.name = 'ApiClientError';
    this.statusCode = error.statusCode;
    this.code = error.code;
    this.details = error.details;
  }
}

type Json = Record<string, unknown> | unknown[];

export interface ApiRequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: Json;
  token?: string;
  headers?: Record<string, string>;
  /** Validates and types the response. Omit for endpoints that return no body. */
  schema?: ZodType<T>;
  timeoutMs?: number;
}

/**
 * Thin fetch wrapper: JSON in/out, bearer token, timeout, and every failure surfaced
 * as an ApiClientError with a stable `code` the UI can translate.
 */
export async function apiFetch<T = void>(
  path: string,
  options: ApiRequestOptions<T> = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        accept: 'application/json',
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    throw new ApiClientError({
      statusCode: 0,
      code: COMMON_ERROR_CODES.NETWORK_ERROR,
      message: err instanceof Error ? err.message : 'Network request failed',
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  const json: unknown = text ? safeJsonParse(text) : undefined;

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    throw new ApiClientError(
      parsed.success
        ? parsed.data
        : {
            statusCode: response.status,
            code: `HTTP_${response.status}`,
            message: response.statusText,
          },
    );
  }

  return options.schema ? options.schema.parse(json) : (json as T);
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
