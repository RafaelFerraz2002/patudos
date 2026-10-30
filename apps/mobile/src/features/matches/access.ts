import { ApiClientError } from '@/api/client';

/**
 * 403/404 on a record's matches: it is not mine (or no longer exists). Retrying never helps,
 * so the screen shows "acesso restrito" instead of the offline state (DES-17).
 */
export function isAccessDenied(error: unknown): boolean {
  return error instanceof ApiClientError && (error.statusCode === 403 || error.statusCode === 404);
}
