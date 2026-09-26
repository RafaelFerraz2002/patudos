import { t } from '@/lib/i18n';
import type { SubmitResult } from '@/lib/submit';

/** Message for a failed submission: the API code's translation, else the form's fallback. */
export function failureMessage(result: SubmitResult, fallback: string): string {
  if (result.kind === 'rateLimited') return t('common.errors.RATE_LIMITED');
  if (result.kind === 'failed' && result.code) {
    const key = `common.errors.${result.code}`;
    const message = t(key);
    if (message !== key) return message;
  }
  return fallback;
}
