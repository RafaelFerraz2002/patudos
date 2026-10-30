/**
 * Every `[PLACEHOLDER]` in the privacy policy and the terms (decision 184): data the code cannot
 * know and the owner fills before `LEGAL_DRAFT = false`. A test keeps this list and the texts in
 * sync. The same list, with notes, is the owner checklist in docs/lancamento.md.
 */
export const LEGAL_PLACEHOLDERS = [
  // Controller
  '[NOME DO RESPONSÁVEL]',
  '[NIF DO RESPONSÁVEL]',
  '[MORADA DO RESPONSÁVEL]',
  '[EMAIL DE PRIVACIDADE]',
  '[EMAIL DE CONTACTO]',
  '[EPD OU NÃO APLICÁVEL]',
  // Processors (with signed DPAs)
  '[FORNECEDOR DE ALOJAMENTO]',
  '[FORNECEDOR DE ARMAZENAMENTO]',
  '[FORNECEDOR DE EMAIL]',
  '[FORNECEDOR DA CÓPIA EXTERNA]',
  // Retention the code does not decide (gaps G9, G11)
  '[PRAZO DA CÓPIA EXTERNA]',
  '[PRAZO DO SENTRY]',
  // Transfers outside the EU (gaps G11, G12): the Sentry region is chosen with the organization,
  // so the code cannot promise it (decision 225)
  '[MECANISMO DE TRANSFERÊNCIA]',
  '[REGIÃO DO SENTRY]',
  // Terms
  '[IDADE MÍNIMA]',
  '[COMO SE AVISAM ALTERAÇÕES]',
  '[LIMITAÇÃO DE RESPONSABILIDADE — JURISTA]',
  '[FORO]',
  '[ENTIDADE RAL]',
] as const;

export type LegalPlaceholder = (typeof LEGAL_PLACEHOLDERS)[number];
