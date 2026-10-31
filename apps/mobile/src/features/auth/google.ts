/**
 * The only door to the native Google sign-in module (decision 246). The package is imported lazily,
 * inside the functions and only when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set: importing it reads
 * the native module's constants straight away, so a dev build made before the module was added
 * (the S24 until it is rebuilt) would crash on start if this file imported it at the top.
 */

// The audience the API checks (decision 235): the WEB client ID, never the Android one.
const CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

/** The Web OAuth client ID, or null (unset or not a client ID) — Google sign-in is then hidden. */
export function googleWebClientId(): string | null {
  // Written out in full: Metro only inlines the literal `process.env.EXPO_PUBLIC_*` expression.
  const raw = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  return raw && CLIENT_ID_RE.test(raw) ? raw : null;
}

export type GoogleSignInErrorKind = 'playServices' | 'failed';

/** A failure on the device side (before the API is called). `code` is the library's, never a token. */
export class GoogleSignInError extends Error {
  constructor(
    readonly kind: GoogleSignInErrorKind,
    readonly code: string | null,
  ) {
    super(`Google sign-in failed (${code ?? 'unknown'})`);
    this.name = 'GoogleSignInError';
  }
}

export interface GoogleAccount {
  idToken: string;
  /** Shown on the new-account card ("Ainda não há uma conta Patudos para …"). */
  email: string;
  /** The Google name, for "Vais aparecer como …" on the new-account card (decision 267). */
  name: string | null;
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let configuredFor: string | null = null;

async function loadGoogle(clientId: string): Promise<GoogleModule> {
  // An inline `require`, not `await import()`: Metro evaluates the module only on this call
  // either way (no bundle splitting in the app), and Jest cannot run `import()` without the
  // experimental VM modules flag.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('@react-native-google-signin/google-signin') as GoogleModule;
  if (configuredFor !== clientId) {
    // Only the default `openid email profile` scopes; no offlineAccess = no server auth code.
    mod.GoogleSignin.configure({ webClientId: clientId });
    configuredFor = clientId;
  }
  return mod;
}

function nativeCode(mod: GoogleModule | null, err: unknown): string | null {
  if (mod?.isErrorWithCode(err)) return String(err.code);
  return null;
}

/**
 * Opens the Google account chooser. Resolves to the ID token and email, or `null` when the person
 * cancelled (or a sign-in is already in progress). Throws `GoogleSignInError` otherwise.
 */
export async function signInWithGoogle(): Promise<GoogleAccount | null> {
  const clientId = googleWebClientId();
  if (!clientId) throw new GoogleSignInError('failed', 'NOT_CONFIGURED');
  let mod: GoogleModule | null = null;
  try {
    mod = await loadGoogle(clientId);
    await mod.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // The legacy SDK hands back the last account without the chooser until it is signed out:
    // after a refused account (409, suspended, …) or before deleting the account, the person
    // must be able to pick (again) on purpose (decision 268).
    try {
      await mod.GoogleSignin.signOut();
    } catch {
      // Nothing signed in yet.
    }
    const res = await mod.GoogleSignin.signIn();
    if (res.type === 'cancelled') return null;
    if (!res.data.idToken) throw new GoogleSignInError('failed', 'NO_ID_TOKEN');
    return {
      idToken: res.data.idToken,
      email: res.data.user.email,
      name: res.data.user.name ?? null,
    };
  } catch (err) {
    if (err instanceof GoogleSignInError) {
      console.warn(err.message);
      throw err;
    }
    // A build without the native module fails on the import itself: no code, "failed".
    const code = nativeCode(mod, err);
    const { statusCodes } = mod ?? { statusCodes: null };
    if (statusCodes && (code === statusCodes.SIGN_IN_CANCELLED || code === statusCodes.IN_PROGRESS))
      return null;
    if (statusCodes && code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE)
      throw new GoogleSignInError('playServices', code);
    // e.g. DEVELOPER_ERROR (10): wrong SHA-1 or client ID in the Google Cloud project.
    const error = new GoogleSignInError('failed', code);
    console.warn(error.message);
    throw error;
  }
}

/** Best effort: forgets the Google account on this phone, so the next sign-in shows the chooser. */
export async function signOutOfGoogle(): Promise<void> {
  const clientId = googleWebClientId();
  if (!clientId) return;
  try {
    const mod = await loadGoogle(clientId);
    await mod.GoogleSignin.signOut();
  } catch {
    // Nothing to undo: the Patudos session is already gone.
  }
}

/** Best effort: removes Patudos from the Google account's authorised apps (after deleting it). */
export async function revokeGoogleAccess(): Promise<void> {
  const clientId = googleWebClientId();
  if (!clientId) return;
  try {
    const mod = await loadGoogle(clientId);
    await mod.GoogleSignin.revokeAccess();
  } catch {
    // The account is deleted either way; the person can still remove access at myaccount.google.com.
  }
}
