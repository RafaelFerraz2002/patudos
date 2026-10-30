/**
 * Every version of the privacy policy and terms of use ever published (the date of the text,
 * `YYYY-MM-DD`). Append only, never remove: an older app still registers with the version it
 * shows, and the API accepts any of these (decision 186).
 */
export const LEGAL_VERSIONS = ['2026-10-30'] as const;
export type LegalVersion = (typeof LEGAL_VERSIONS)[number];

/**
 * The current version, shown on the web pages and recorded with each registration
 * (decisions 183, 186). Bump it (and append it to `LEGAL_VERSIONS`) whenever the text of
 * either page changes, including when the draft becomes final (decision 226). Deploy the API
 * before the web and the app: an app sending a version the API does not know yet gets a 422.
 */
export const LEGAL_VERSION: LegalVersion = '2026-10-30';

/** Paths of the legal pages on the public web (the app prefixes them with its web origin). */
export const LEGAL_PATHS = {
  privacy: '/privacidade',
  terms: '/termos',
  deleteAccount: '/privacidade#apagar-conta',
} as const;
export type LegalPathKind = keyof typeof LEGAL_PATHS;
