import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { qrApi } from '@/api/qr';
import { useSession } from '@/auth/session-store';
import { SharingUnavailableError } from '@/features/alerts/share';

function authHeaders(): Record<string, string> {
  const token = useSession.getState().tokens?.accessToken;
  return token ? { authorization: `Bearer ${token}` } : {};
}

/** One cached PNG per token: a regenerated token never shows the old image. */
export function qrPngFile(animalId: string, token: string): File {
  return new File(Paths.cache, `qr-${animalId}-${token}.png`);
}

/**
 * The QR PNG needs the bearer token, so it is downloaded into the cache directory and shown
 * from the local file. A file already there is reused. Returns the local file URI.
 */
export async function downloadQrPng(
  animalId: string,
  token: string,
  pngUrl: string,
): Promise<string> {
  const destination = qrPngFile(animalId, token);
  if (destination.exists) return destination.uri;
  const file = await File.downloadFileAsync(qrApi.absoluteUrl(pngUrl), destination, {
    headers: authHeaders(),
    idempotent: true,
  });
  return file.uri;
}

/** Drops the cached PNG of an old token (after a regeneration). Never throws. */
export function evictQrPng(animalId: string, token: string): void {
  try {
    const file = qrPngFile(animalId, token);
    if (file.exists) file.delete();
  } catch {
    // Cache cleanup is best effort; the OS clears the cache directory anyway.
  }
}

/**
 * Downloads the printable collar tag (owner only; needs the bearer token) into the cache
 * directory and opens the share sheet so it can be printed or sent. Returns the local file URI.
 */
export async function downloadAndShareQrTag(
  animalId: string,
  pdfUrl: string,
  dialogTitle: string,
): Promise<string> {
  if (!(await Sharing.isAvailableAsync())) throw new SharingUnavailableError();
  const destination = new File(Paths.cache, `patudos-coleira-${animalId}.pdf`);
  const file = await File.downloadFileAsync(qrApi.absoluteUrl(pdfUrl), destination, {
    headers: authHeaders(),
    idempotent: true,
  });
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
  return file.uri;
}
