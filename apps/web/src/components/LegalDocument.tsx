import { LEGAL_VERSION } from '@patudos/shared';
import Link from 'next/link';
import type React from 'react';
import { copy } from '@/lib/copy';
import { interpolate } from '@/lib/i18n';
import { formatLegalDate } from '@/lib/legal/format';
import { PLACEHOLDER_PATTERN } from '@/lib/legal/text';
import type {
  LegalBlock,
  LegalDocument as LegalDocumentData,
  LegalInline,
  LegalSection,
  LegalText,
} from '@/lib/legal/types';

// "Última atualização: {{date}}" with the date in a <time> element.
const [updatedBefore, updatedAfter = ''] = copy.legal.updated.split('{{date}}');

// One capture group: `split` keeps the placeholders at the odd indexes.
const PLACEHOLDER_SPLIT = new RegExp(`(${PLACEHOLDER_PATTERN.source})`);

/** Plain text with every `[PLACEHOLDER]` in a <mark>, so nobody mistakes it for final text. */
function withMarks(text: string): React.ReactNode {
  const parts = text.split(PLACEHOLDER_SPLIT);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? <mark key={i}>{part}</mark> : part ? <span key={i}>{part}</span> : null,
  );
}

function Inline({ run }: { run: LegalInline }) {
  if (typeof run === 'string') return withMarks(run);
  if ('strong' in run) return <strong>{withMarks(run.strong)}</strong>;
  // Site paths (`/termos`, `/privacidade#…`) navigate inside the app; anything else is external.
  if (run.href.startsWith('/') || run.href.startsWith('#'))
    return <Link href={run.href}>{withMarks(run.text)}</Link>;
  return (
    <a href={run.href} rel="noopener noreferrer">
      {withMarks(run.text)}
    </a>
  );
}

function Text({ text }: { text: LegalText }) {
  if (typeof text === 'string') return withMarks(text);
  return text.map((run, i) => <Inline key={i} run={run} />);
}

function Block({ block, id }: { block: LegalBlock; id: string }) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p className={block.tone === 'callout' ? 'legal-callout' : undefined}>
          <Text text={block.text} />
        </p>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag>
          {block.items.map((item, i) => (
            <li key={i}>
              <Text text={item} />
            </li>
          ))}
        </Tag>
      );
    }
    case 'table': {
      const captionId = `${id}-caption`;
      // Below 600 px each row becomes a card with the column names as labels (`data-label`,
      // globals.css), so the legal basis and the retention period are never off-screen. The
      // explicit roles keep the table semantics when CSS changes the display. Wider screens:
      // the table scrolls inside this box, never the page; focusable so keyboards can scroll it.
      return (
        <div className="legal-table" role="region" aria-labelledby={captionId} tabIndex={0}>
          <table role="table">
            <caption id={captionId}>{block.caption}</caption>
            <thead role="rowgroup">
              <tr role="row">
                {block.columns.map((column) => (
                  <th key={column} scope="col" role="columnheader">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {block.rows.map((row, r) => (
                <tr key={r} role="row">
                  {row.map((cell, c) => (
                    <td key={c} role="cell" data-label={block.columns[c]}>
                      <Text text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}

function Section({ section }: { section: LegalSection }) {
  const headingId = `${section.id}-title`;
  const className = section.highlight ? 'legal-section legal-section--highlight' : 'legal-section';
  return (
    <section id={section.id} className={className} aria-labelledby={headingId}>
      <h2 id={headingId}>{section.heading}</h2>
      {section.blocks.map((block, i) => (
        <Block key={i} block={block} id={`${section.id}-${i}`} />
      ))}
    </section>
  );
}

/**
 * The privacy policy or the terms of use (decision 182): draft banner, title, last-updated date
 * and version, a table of contents and one `<section id>` per entry, so `#apagar-conta` and the
 * other anchors can be linked from the app and the Play listing.
 */
export function LegalDocument({ doc, draft }: { doc: LegalDocumentData; draft: boolean }) {
  return (
    <article className="legal">
      {draft ? (
        <p className="legal-draft" role="note">
          {copy.legal.draftBanner}
        </p>
      ) : null}
      <h1>{doc.title}</h1>
      <p className="legal-meta">
        {updatedBefore}
        <time dateTime={LEGAL_VERSION}>{formatLegalDate(LEGAL_VERSION)}</time>
        {updatedAfter}
        {' · '}
        {interpolate(copy.legal.version, { version: LEGAL_VERSION })}
      </p>
      {doc.intro.map((text, i) => (
        <p key={i}>
          <Text text={text} />
        </p>
      ))}
      <nav className="legal-toc" aria-labelledby="legal-contents">
        <h2 id="legal-contents">{copy.legal.contents}</h2>
        <ol>
          {doc.sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.heading}</a>
            </li>
          ))}
        </ol>
      </nav>
      {doc.sections.map((section) => (
        <Section key={section.id} section={section} />
      ))}
    </article>
  );
}
