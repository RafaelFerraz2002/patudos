/**
 * Pure rules for "Continuar com o Google" (decisions 237, 241). The API uses both; the app none.
 */

const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);
const DISPLAY_NAME_MAX = 60;
const DISPLAY_NAME_MIN = 2;
const DISPLAY_NAME_FALLBACK = 'Patudo';

export interface GoogleEmailClaims {
  email: string;
  emailVerified: boolean;
  /** The `hd` claim (Google Workspace domain); null for personal Google accounts. */
  hostedDomain: string | null;
}

/**
 * Whether Google vouches that whoever holds this Google account controls the email (decision
 * 237, Google's own guidance): a Gmail address, or a verified address of a Google Workspace
 * account (`hd`). A personal Google account created with another domain's address may have
 * verified it years ago and no longer control it, so it never links to an existing account.
 */
export function isGoogleEmailAuthoritative(claims: GoogleEmailClaims): boolean {
  if (!claims.emailVerified) return false;
  const domain = claims.email.slice(claims.email.lastIndexOf('@') + 1).toLowerCase();
  return GMAIL_DOMAINS.has(domain) || Boolean(claims.hostedDomain);
}

/** Cut to `max` code points (never splitting a surrogate pair), without a trailing space. */
function cut(value: string, max: number): string {
  return Array.from(value).slice(0, max).join('').trimEnd();
}

function codePoints(value: string): number {
  return Array.from(value).length;
}

/**
 * Display name for an account created with Google (decision 241): the Google name with its
 * whitespace collapsed, else the email's local part before `+`, else "Patudo". At most 60 code
 * points, at least 2 (the limits of `displayNameSchema`). Editable in "Editar perfil".
 */
export function displayNameFromGoogle(name: string | null, email: string): string {
  const fromName = cut((name ?? '').replace(/\s+/g, ' ').trim(), DISPLAY_NAME_MAX);
  if (codePoints(fromName) >= DISPLAY_NAME_MIN) return fromName;
  const local = email.slice(0, Math.max(0, email.lastIndexOf('@'))).split('+')[0] ?? '';
  const fromEmail = cut(local.trim(), DISPLAY_NAME_MAX);
  if (codePoints(fromEmail) >= DISPLAY_NAME_MIN) return fromEmail;
  return DISPLAY_NAME_FALLBACK;
}
