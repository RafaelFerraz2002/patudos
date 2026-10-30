/**
 * Every version of the privacy policy and terms of use ever published (the date of the text,
 * `YYYY-MM-DD`). Append only, never remove: an older app still registers with the version it
 * shows, and the API accepts any of these (decision 186).
 */
export const LEGAL_VERSIONS = ['2026-10-30'] as const;
export type LegalVersion = (typeof LEGAL_VERSIONS)[number];

/**
 * The current version, shown on the web pages and recorded with each registration
 * (decisions 183, 186).
 */
export const LEGAL_VERSION: LegalVersion = '2026-10-30';

/** Paths of the legal pages on the public web (the app prefixes them with its web origin). */
export const LEGAL_PATHS = {
  privacy: '/privacidade',
  terms: '/termos',
  deleteAccount: '/privacidade#apagar-conta',
} as const;
export type LegalPathKind = keyof typeof LEGAL_PATHS;
