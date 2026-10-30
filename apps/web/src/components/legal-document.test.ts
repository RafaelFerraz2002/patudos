// @vitest-environment jsdom
import { LEGAL_VERSION } from '@patudos/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { formatLegalDate } from '@/lib/legal/format';
import { LEGAL_PLACEHOLDERS } from '@/lib/legal/placeholders';
import { privacyPolicy } from '@/lib/legal/privacy';
import { termsOfUse } from '@/lib/legal/terms';
import type { LegalDocument as LegalDocumentData } from '@/lib/legal/types';
import { LegalDocument } from './LegalDocument';

// `next/link` resolves its own copy of React outside a Next build; a plain <a> is enough here
// (the real links are covered by e2e/legal.spec.ts).
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ href, children, ...rest }: { href: string; children?: unknown }) =>
      createElement('a', { href, ...rest }, children as never),
  };
});

const DRAFT = 'Rascunho — rever com jurista antes de publicar';

function render(doc: LegalDocumentData, draft = true): HTMLElement {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(createElement(LegalDocument, { doc, draft }));
  return container;
}

const SAMPLE: LegalDocumentData = {
  title: 'Documento',
  description: 'Descrição.',
  intro: ['Introdução.'],
  sections: [
    {
      id: 'um',
      heading: 'Um',
      blocks: [
        {
          type: 'paragraph',
          text: 'Responsável: [NOME DO RESPONSÁVEL], em [MORADA DO RESPONSÁVEL].',
        },
        {
          type: 'paragraph',
          tone: 'callout',
          text: [
            'Ver ',
            { href: '/termos', text: 'os termos' },
            ', ',
            { href: '/privacidade#dois', text: 'a secção dois' },
            ', ',
            { href: 'https://www.cnpd.pt', text: 'a CNPD' },
            ' e ',
            { strong: 'isto' },
            '.',
          ],
        },
        { type: 'list', ordered: true, items: ['primeiro', 'segundo'] },
      ],
    },
    {
      id: 'dois',
      heading: 'Dois',
      highlight: true,
      blocks: [
        {
          type: 'table',
          caption: 'Tabela de teste',
          columns: ['Dados', 'Para quê'],
          rows: [
            ['Email', 'Entrar'],
            ['Telefone', ['Só com ', { strong: 'autorização' }]],
          ],
        },
        { type: 'list', items: ['solto'] },
      ],
    },
  ],
};

describe('LegalDocument', () => {
  it('shows the draft banner as a note at the top', () => {
    const page = render(SAMPLE);
    const note = page.querySelector('[role="note"]');
    expect(note?.textContent).toBe(DRAFT);
    const article = page.querySelector('article');
    expect(article?.firstElementChild).toBe(note);
  });

  it('has no draft banner once the texts are final', () => {
    const page = render(SAMPLE, false);
    expect(page.querySelector('[role="note"]')).toBeNull();
    expect(page.textContent).not.toContain(DRAFT);
  });

  it('has one h1, the last-updated date and the version', () => {
    const page = render(SAMPLE);
    const h1s = page.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe('Documento');
    const time = page.querySelector('time');
    expect(time?.getAttribute('datetime')).toBe(LEGAL_VERSION);
    const meta = time?.parentElement?.textContent ?? '';
    expect(meta).toContain(`Última atualização: ${formatLegalDate(LEGAL_VERSION)}`);
    expect(meta).toContain(`Versão ${LEGAL_VERSION}`);
  });

  it('lists every section in the table of contents, linked to its anchor', () => {
    const page = render(SAMPLE);
    const nav = page.querySelector('nav');
    expect(nav?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(page.querySelector(`#${nav?.getAttribute('aria-labelledby')}`)?.textContent).toBe(
      'Nesta página',
    );
    const links = [...(nav?.querySelectorAll('a') ?? [])].map((a) => [
      a.getAttribute('href'),
      a.textContent,
    ]);
    expect(links).toEqual([
      ['#um', 'Um'],
      ['#dois', 'Dois'],
    ]);
  });

  it('renders each section with its id and an h2 heading', () => {
    const page = render(SAMPLE);
    for (const [id, heading] of [
      ['um', 'Um'],
      ['dois', 'Dois'],
    ]) {
      const section = page.querySelector(`section#${id}`);
      expect(section?.querySelector('h2')?.textContent).toBe(heading);
      expect(section?.getAttribute('aria-labelledby')).toBe(section?.querySelector('h2')?.id);
    }
    expect(page.querySelector('section#dois')?.className).toContain('legal-section--highlight');
    expect(page.querySelector('section#um')?.className).not.toContain('legal-section--highlight');
  });

  it('highlights placeholders with <mark>', () => {
    const page = render(SAMPLE);
    const marks = [...page.querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toEqual(['[NOME DO RESPONSÁVEL]', '[MORADA DO RESPONSÁVEL]']);
    expect(page.querySelector('section#um p')?.textContent).toBe(
      'Responsável: [NOME DO RESPONSÁVEL], em [MORADA DO RESPONSÁVEL].',
    );
  });

  it('renders links, bold runs, callouts and lists', () => {
    const page = render(SAMPLE);
    const callout = page.querySelector('.legal-callout');
    expect(callout?.textContent).toBe('Ver os termos, a secção dois, a CNPD e isto.');
    const anchors = [...(callout?.querySelectorAll('a') ?? [])];
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual([
      '/termos',
      '/privacidade#dois',
      'https://www.cnpd.pt',
    ]);
    expect(anchors[2].getAttribute('rel')).toBe('noopener noreferrer');
    expect(anchors[0].getAttribute('rel')).toBeNull();
    expect(callout?.querySelector('strong')?.textContent).toBe('isto');
    expect(page.querySelector('section#um ol')?.querySelectorAll('li')).toHaveLength(2);
    expect(page.querySelector('section#dois ul')?.textContent).toBe('solto');
  });

  it('renders tables with a caption and column headers in a labelled scroll region', () => {
    const page = render(SAMPLE);
    const table = page.querySelector('table');
    expect(table?.querySelector('caption')?.textContent).toBe('Tabela de teste');
    const headers = [...(table?.querySelectorAll('thead th') ?? [])];
    expect(headers.map((th) => [th.textContent, th.getAttribute('scope')])).toEqual([
      ['Dados', 'col'],
      ['Para quê', 'col'],
    ]);
    expect(table?.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(table?.querySelectorAll('tbody td')).toHaveLength(4);
    // Phone layout (DES-3): every cell carries its column name for the card labels.
    expect([...(table?.querySelectorAll('tbody td') ?? [])].map((td) => td.dataset.label)).toEqual([
      'Dados',
      'Para quê',
      'Dados',
      'Para quê',
    ]);
    expect(table?.querySelector('tbody strong')?.textContent).toBe('autorização');
    const region = table?.parentElement;
    expect(region?.getAttribute('role')).toBe('region');
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(page.querySelector(`#${region?.getAttribute('aria-labelledby')}`)?.textContent).toBe(
      'Tabela de teste',
    );
  });

  it('uses unique element ids', () => {
    for (const doc of [privacyPolicy, termsOfUse, SAMPLE]) {
      const ids = [...render(doc).querySelectorAll('[id]')].map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('renders the real documents with every placeholder highlighted', () => {
    const marks = new Set(
      [privacyPolicy, termsOfUse].flatMap((doc) =>
        [...render(doc).querySelectorAll('mark')].map((m) => m.textContent),
      ),
    );
    expect([...marks].sort()).toEqual([...LEGAL_PLACEHOLDERS].sort());
    const privacy = render(privacyPolicy);
    expect(privacy.querySelector('section#apagar-conta')).not.toBeNull();
    expect(privacy.querySelectorAll('table').length).toBeGreaterThan(0);
  });

  it('links every internal anchor of the documents to an existing element', () => {
    for (const [doc, path] of [
      [privacyPolicy, '/privacidade'],
      [termsOfUse, '/termos'],
    ] as const) {
      const page = render(doc);
      for (const a of page.querySelectorAll('a')) {
        const href = a.getAttribute('href') ?? '';
        const local = href.startsWith('#')
          ? href
          : href.startsWith(`${path}#`)
            ? href.slice(path.length)
            : null;
        if (local) expect(page.querySelector(local), href).not.toBeNull();
      }
    }
  });
});
