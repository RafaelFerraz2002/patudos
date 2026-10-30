import { Alert, Linking } from 'react-native';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * "+351 913 000 111": Portuguese numbers (with or without +351/00351) grouped 3-3-3, the way
 * people read them out; anything else is shown as typed.
 */
export function formatPhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[\s-]/g, '');
  const pt = /^(?:\+351|00351)?(\d{9})$/.exec(digits);
  if (!pt?.[1]) return trimmed;
  const national = pt[1].replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
  return digits.length === 9 ? national : `+351 ${national}`;
}

/** `tel:` link (no spaces). */
export function telUrl(raw: string): string {
  return `tel:${raw.replace(/\s+/g, '')}`;
}

/**
 * Opens the dialler; when the phone cannot (a tablet, no dialler app) says so and shows the
 * number to dial elsewhere, instead of a button that silently does nothing.
 */
export async function openPhoneCall(raw: string, t: Translate): Promise<void> {
  try {
    await Linking.openURL(telUrl(raw));
  } catch {
    Alert.alert(
      t('common.callFailedTitle'),
      t('common.callFailedBody', { phone: formatPhone(raw) }),
    );
  }
}
