import { LEGAL_PATHS, type LegalPathKind } from '@patudos/shared';
import { Linking } from 'react-native';

/**
 * Origin of the public web (`EXPO_PUBLIC_WEB_URL`, e.g. `https://patudos.pt`; emulator
 * `http://10.0.2.2:3001`), read at call time like `EXPO_PUBLIC_API_URL` (decision 187). Null when
 * unset or not http(s): the legal links then hide themselves.
 */
export function webOrigin(): string | null {
  // Written out in full: Metro only inlines the literal `process.env.EXPO_PUBLIC_*` expression.
  const raw = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (!raw || !/^https?:\/\/[^/\s]/i.test(raw)) return null;
  return raw.replace(/\/+$/, '');
}

/** Absolute URL of a legal page (privacy policy, terms, account deletion), or null. */
export function legalUrl(kind: LegalPathKind): string | null {
  const origin = webOrigin();
  return origin ? `${origin}${LEGAL_PATHS[kind]}` : null;
}

/** Opens a legal page in the browser; a missing origin or browser is not an error. */
export async function openLegal(kind: LegalPathKind): Promise<void> {
  const url = legalUrl(kind);
  if (!url) return;
  await Linking.openURL(url).catch(() => undefined);
}
