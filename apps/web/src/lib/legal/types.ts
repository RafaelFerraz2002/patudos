/**
 * Legal texts as data (decision 182): the privacy policy and the terms of use are typed
 * structures rendered by one component, so tests can check their content without a Markdown
 * parser or searching JSX. Text is pt-PT. Anything the code cannot know is written as an
 * `[UPPERCASE PLACEHOLDER]` listed in `LEGAL_PLACEHOLDERS` (decision 184); the renderer
 * highlights it.
 */

/** A link inside a text run. Internal links are site paths (`/termos`, `/privacidade#…`). */
export interface LegalLink {
  readonly href: string;
  readonly text: string;
}

/** Bold text inside a run. */
export interface LegalStrong {
  readonly strong: string;
}

export type LegalInline = string | LegalLink | LegalStrong;

/** Text of a paragraph, list item or table cell: one string, or runs rendered in order. */
export type LegalText = string | readonly LegalInline[];

export interface LegalParagraph {
  readonly type: 'paragraph';
  readonly text: LegalText;
  /** `callout`: shown as a highlighted note (e.g. the deletion steps). */
  readonly tone?: 'callout';
}

export interface LegalList {
  readonly type: 'list';
  readonly ordered?: boolean;
  readonly items: readonly LegalText[];
}

export interface LegalTable {
  readonly type: 'table';
  /** Rendered as `<caption>`; also what a screen reader announces. */
  readonly caption: string;
  /** Column headers (`<th scope="col">`). */
  readonly columns: readonly string[];
  /** One entry per row; each row has exactly `columns.length` cells. */
  readonly rows: readonly (readonly LegalText[])[];
}

export type LegalBlock = LegalParagraph | LegalList | LegalTable;

export interface LegalSection {
  /** Anchor (`#id`): lowercase ASCII and hyphens, unique in the document. */
  readonly id: string;
  readonly heading: string;
  /** Visually highlighted section (the account deletion one — Play requirement, decision 185). */
  readonly highlight?: boolean;
  readonly blocks: readonly LegalBlock[];
}

export interface LegalDocument {
  /** `<h1>` and the page title. */
  readonly title: string;
  /** Meta description of the page. */
  readonly description: string;
  /** Paragraphs before the table of contents. */
  readonly intro: readonly LegalText[];
  readonly sections: readonly LegalSection[];
}
