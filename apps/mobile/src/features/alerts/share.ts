import { type Alert } from '@patudos/shared';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { alertsApi } from '@/api/alerts';
import { useSession } from '@/auth/session-store';
import { formatRelativeTime, type Translate } from '@/features/posts/time';

export interface ShareContent {
  message: string;
  url?: string;
}

/**
 * Text for the system share sheet. iOS shows `url` as a rich link next to the message, so the
 * link only goes inside the message on Android (which ignores `url`).
 */
export function buildShareContent(
  alert: Pick<Alert, 'animal' | 'lastSeenAt' | 'shareUrl'>,
  options: { t: Translate; now: Date; locale: string; platform: string },
): ShareContent {
  const { t, now, locale, platform } = options;
  const when = formatRelativeTime(alert.lastSeenAt, now, locale, t);
  const text = (url: string) =>
    t('alerts.detail.shareText', { name: alert.animal.name, when, url }).trim();
  return platform === 'ios'
    ? { message: text(''), url: alert.shareUrl }
    : { message: text(alert.shareUrl) };
}

export class SharingUnavailableError extends Error {
  constructor() {
    super('Sharing is not available on this device');
    this.name = 'SharingUnavailableError';
  }
}

/**
 * Downloads the alert poster (owner only; needs the bearer token) into the cache directory and
 * opens the share sheet so it can be printed or sent. Returns the local file URI.
 */
export async function downloadAndSharePoster(alertId: string, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) throw new SharingUnavailableError();
  const token = useSession.getState().tokens?.accessToken;
  const destination = new File(Paths.cache, `patudos-cartaz-${alertId}.pdf`);
  const file = await File.downloadFileAsync(alertsApi.posterUrl(alertId), destination, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    idempotent: true,
  });
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
  return file.uri;
}
