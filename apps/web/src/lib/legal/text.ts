import type { LegalBlock, LegalDocument, LegalInline, LegalText } from './types';

/** Placeholders the owner still has to fill: `[` + uppercase letter … `]` (decision 184). */
export const PLACEHOLDER_PATTERN = /\[[A-ZÀ-Ý][^\]]*\]/g;

function inlineText(run: LegalInline): string {
  if (typeof run === 'string') return run;
  return 'strong' in run ? run.strong : run.text;
}

/** Plain text of a paragraph, list item or cell. */
export function plainText(text: LegalText): string {
  return typeof text === 'string' ? text : text.map(inlineText).join('');
}

function blockTexts(block: LegalBlock): string[] {
  switch (block.type) {
    case 'paragraph':
      return [plainText(block.text)];
    case 'list':
      return block.items.map(plainText);
    case 'table':
      return [block.caption, ...block.columns, ...block.rows.flat().map(plainText)];
  }
}

/** Every piece of visible text of a document, in reading order (titles, cells, link texts). */
export function documentTexts(doc: LegalDocument): string[] {
  return [
    doc.title,
    doc.description,
    ...doc.intro.map(plainText),
    ...doc.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap(blockTexts)]),
  ];
}

/** Every link target of a document. */
export function documentLinks(doc: LegalDocument): string[] {
  const texts: LegalText[] = [
    ...doc.intro,
    ...doc.sections.flatMap((s) =>
      s.blocks.flatMap((b): LegalText[] =>
        b.type === 'paragraph' ? [b.text] : b.type === 'list' ? [...b.items] : b.rows.flat(),
      ),
    ),
  ];
  return texts.flatMap((t) =>
    typeof t === 'string'
      ? []
      : t.flatMap((run) => (typeof run !== 'string' && 'href' in run ? [run.href] : [])),
  );
}

/** Distinct placeholders used in the documents, sorted. */
export function placeholdersIn(...docs: LegalDocument[]): string[] {
  const found = new Set<string>();
  for (const doc of docs)
    for (const text of documentTexts(doc))
      for (const match of text.matchAll(PLACEHOLDER_PATTERN)) found.add(match[0]);
  return [...found].sort();
}
