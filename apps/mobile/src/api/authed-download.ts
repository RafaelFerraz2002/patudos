import { File } from 'expo-file-system';
import { useSession } from '@/auth/session-store';
import { refreshTokens } from './authed-fetch';

/**
 * expo-file-system rejects non-2xx downloads with "Unable to download a file: response has
 * status: 401" (Android) / "… response has status 401" (iOS); the status is only in the text.
 */
export function isUnauthorizedDownload(err: unknown): boolean {
  return err instanceof Error && /response has status:? 401\b/.test(err.message);
}

const bearer = (token: string | undefined): Record<string, string> =>
  token ? { authorization: `Bearer ${token}` } : {};

/**
 * `File.downloadFileAsync` with the current access token (owner-only PDFs and PNGs). An expired
 * token (401) is refreshed once, like `authedFetch`, and the download retried; if the refresh
 * is rejected the original error is rethrown.
 */
export async function authedDownload(url: string, destination: File): Promise<File> {
  const token = useSession.getState().tokens?.accessToken;
  try {
    return await File.downloadFileAsync(url, destination, {
      headers: bearer(token),
      idempotent: true,
    });
  } catch (err) {
    if (!token || !isUnauthorizedDownload(err)) throw err;
    const fresh = await refreshTokens();
    if (!fresh) throw err;
    return File.downloadFileAsync(url, destination, {
      headers: bearer(fresh.accessToken),
      idempotent: true,
    });
  }
}
