import { useMutation } from '@tanstack/react-query';
import { errorMessageKey } from '@/features/auth/error-message';
import { exportMyData, SharingUnavailableError } from './export-data';

export function useExportData() {
  return useMutation({ mutationFn: (dialogTitle: string) => exportMyData(dialogTitle) });
}

/** i18n key for an export failure. */
export function exportErrorKey(error: unknown): string {
  if (error instanceof SharingUnavailableError) return 'auth.profile.exportUnavailable';
  return errorMessageKey(error);
}
