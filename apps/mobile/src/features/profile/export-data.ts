import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { meApi } from '@/api/auth';

export class SharingUnavailableError extends Error {
  constructor() {
    super('Sharing is not available on this device');
    this.name = 'SharingUnavailableError';
  }
}

/**
 * GDPR export: fetches the user's data as JSON, writes it to the app cache and opens the
 * system share sheet. Returns the file URI. The file stays in the (app-private) cache
 * directory so the receiving app can still read it after the sheet closes.
 */
export async function exportMyData(dialogTitle: string): Promise<string> {
  if (!(await Sharing.isAvailableAsync())) throw new SharingUnavailableError();
  const data = await meApi.export();
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `patudos-export-${stamp}.json`);
  file.write(JSON.stringify(data, null, 2));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle,
  });
  return file.uri;
}
