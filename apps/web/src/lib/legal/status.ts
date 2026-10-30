/**
 * While true, /privacidade and /termos show the "Rascunho — rever com jurista antes de publicar"
 * banner and are `noindex` (decision 183). Set to false only after the legal review and once
 * every `LEGAL_PLACEHOLDERS` entry is filled (docs/lancamento.md, owner TODOs).
 */
export const LEGAL_DRAFT = true;

/**
 * `LEGAL_VERSIONS` recorded at registration while the texts were drafts (decision 226). The final
 * text gets a new version: setting `LEGAL_DRAFT = false` while `LEGAL_VERSION` is one of these
 * fails `legal.test.ts`, so draft-time and final accounts never share a version.
 */
export const DRAFT_LEGAL_VERSIONS: readonly string[] = ['2026-10-30'];
