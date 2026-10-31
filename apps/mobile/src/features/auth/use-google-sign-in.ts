import { AUTH_ERROR_CODES, type LegalVersion, type Locale } from '@patudos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/api/auth';
import { errorMessageKey, getErrorCode } from './error-message';
import {
  type GoogleAccount,
  GoogleSignInError,
  googleWebClientId,
  signInWithGoogle,
} from './google';
import { useStartSession } from './use-auth-mutations';

export const authProvidersQueryKey = ['auth', 'providers'] as const;

/**
 * `GET /auth/providers` (decision 234). Only asked when this build has a Google client ID: a
 * build without one never shows the button, so it has nothing to ask.
 */
export function useAuthProviders() {
  return useQuery({
    queryKey: authProvidersQueryKey,
    queryFn: authApi.providers,
    staleTime: 60 * 60 * 1000,
    // A failed first answer would hide the button (login) or claim Google is off (delete
    // screen, which also offers "Tentar novamente"): two quick retries first (decision 268).
    retry: 2,
    retryDelay: 1000,
    enabled: googleWebClientId() !== null,
  });
}

/** The button shows only with the client ID **and** the server saying Google is on. */
export function useGoogleAvailable(): boolean {
  const providers = useAuthProviders();
  return googleWebClientId() !== null && providers.data?.google === true;
}

export type GoogleSignInResult =
  | { kind: 'signedIn' }
  | { kind: 'cancelled' }
  /** No Patudos account for this Google account yet: show the terms, then send them (R17). */
  | { kind: 'needsTerms'; account: GoogleAccount };

export interface GoogleSignInVars {
  locale: Locale;
  /** Accepted terms: sent at once from the register screen, after the card from the login. */
  termsVersion?: LegalVersion;
  /** Repeats the request with the token already chosen (the new-account card's "Criar conta"). */
  account?: GoogleAccount;
  /** The name typed on the register form, for a new account only (decision 267). */
  displayName?: string;
}

/**
 * Google chooser → `POST /auth/google` → session, like login/register. The ID token stays in
 * memory (the mutation and the screen's state), never in route params (decision 249).
 */
export function useGoogleSignIn() {
  const start = useStartSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      locale,
      termsVersion,
      account: chosen,
      displayName,
    }: GoogleSignInVars): Promise<GoogleSignInResult> => {
      const account = chosen ?? (await signInWithGoogle());
      if (!account) return { kind: 'cancelled' };
      try {
        await start(
          await authApi.google({
            idToken: account.idToken,
            locale,
            ...(termsVersion ? { termsVersion } : {}),
            ...(displayName ? { displayName } : {}),
          }),
        );
        return { kind: 'signedIn' };
      } catch (err) {
        if (!termsVersion && getErrorCode(err) === AUTH_ERROR_CODES.TERMS_REQUIRED) {
          return { kind: 'needsTerms', account };
        }
        throw err;
      }
    },
    onError: (err) => {
      // The server turned Google off since the providers answer was cached: hide the button.
      if (getErrorCode(err) === AUTH_ERROR_CODES.GOOGLE_SIGN_IN_DISABLED) {
        queryClient.setQueryData(authProvidersQueryKey, { google: false });
      }
    },
  });
}

/** i18n key for a Google sign-in failure: the device side (`auth.google.*`) or the API's code. */
export function googleErrorMessageKey(error: unknown): string {
  if (error instanceof GoogleSignInError) return `auth.google.${error.kind}`;
  return errorMessageKey(error);
}
