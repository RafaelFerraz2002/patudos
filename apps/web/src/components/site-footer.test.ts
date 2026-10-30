// @vitest-environment jsdom
import { LEGAL_PATHS } from '@patudos/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { SiteFooter } from './SiteFooter';

// `next/link` resolves its own copy of React outside a Next build; a plain <a> is enough here
// (the real links are covered by e2e/legal.spec.ts).
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ href, children, ...rest }: { href: string; children?: unknown }) =>
      createElement('a', { href, ...rest }, children as never),
  };
});

function render(): HTMLElement {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(createElement(SiteFooter));
  return container;
}

describe('SiteFooter', () => {
  it('is a footer with a labelled navigation', () => {
    const page = render();
    const footer = page.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer?.querySelector('nav')?.getAttribute('aria-label')).toBe('Informação legal');
  });

  it('links to the privacy policy, the terms and account deletion', () => {
    const links = [...render().querySelectorAll('nav a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Política de privacidade', LEGAL_PATHS.privacy],
      ['Termos de utilização', LEGAL_PATHS.terms],
      ['Apagar conta', LEGAL_PATHS.deleteAccount],
    ]);
  });

  it('shows the copyright line', () => {
    expect(render().querySelector('footer')?.textContent).toContain('© Patudos');
  });
});
