import { expect, test, type Page } from '@playwright/test';

/**
 * Legal pages (/privacidade, /termos) and the site footer that links to them from every page
 * (launch pack spec §7, §11). The alert slug and the collar token come from the seed through the
 * API, so nothing is hard-coded.
 */
const API_URL = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3000';
const OWNER = { email: 'ana.silva@patudos.dev', password: 'patudos123' };
const PORTO = { lat: 41.1579, lng: -8.6291 };
const ORG_SLUG = 'associacao-patas-de-exemplo';
const DRAFT = 'Rascunho — rever com jurista antes de publicar';
const VERSION = '2026-10-30';

const LEGAL_PAGES = [
  { path: '/privacidade', title: 'Política de privacidade' },
  { path: '/termos', title: 'Termos de utilização' },
] as const;

const FOOTER_LINKS = [
  { name: 'Política de privacidade', href: '/privacidade' },
  { name: 'Termos de utilização', href: '/termos' },
  { name: 'Apagar conta', href: '/privacidade#apagar-conta' },
] as const;

async function api<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}`);
  return (await res.json()) as T;
}

async function seededAlertSlug(): Promise<string> {
  const page = await api<{ items: { status: string; publicSlug: string }[] }>(
    `/v1/alerts/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10`,
  );
  const alert = page.items.find((a) => a.status === 'ACTIVE');
  if (!alert) throw new Error('No active alert near Porto: run `pnpm seed` first');
  return alert.publicSlug;
}

/** Bolinhas' collar token, read through Ana's own API. */
async function seededQrToken(): Promise<string> {
  const login = await api<{ tokens: { accessToken: string } }>('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(OWNER),
  });
  const token = login.tokens.accessToken;
  const animals = await api<{ id: string; name: string }[]>('/v1/me/animals', {}, token);
  const bolinhas = animals.find((a) => a.name === 'Bolinhas');
  if (!bolinhas) throw new Error('Bolinhas not found: run `pnpm seed` first');
  return (await api<{ token: string }>(`/v1/animals/${bolinhas.id}/qr`, {}, token)).token;
}

function footerNav(page: Page) {
  return page.getByRole('contentinfo').getByRole('navigation', { name: 'Informação legal' });
}

async function expectFooter(page: Page) {
  const nav = footerNav(page);
  await expect(nav.getByRole('link')).toHaveCount(FOOTER_LINKS.length);
  for (const { name, href } of FOOTER_LINKS)
    await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  await expect(page.getByRole('contentinfo').getByText('© Patudos')).toBeVisible();
}

/** No horizontal scroll of the page itself (wide tables scroll inside their own box). */
async function expectNoPageScrollX(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('legal pages', () => {
  for (const { path, title } of LEGAL_PAGES) {
    test(`${path} is a static draft page with title, version and contents`, async ({ page }) => {
      // The browser never calls the API (nor the web's own route handlers) on these pages.
      const apiOrigin = new URL(API_URL).origin;
      const calls: string[] = [];
      page.on('request', (req) => {
        const url = new URL(req.url());
        if (url.origin === apiOrigin || url.pathname.startsWith('/api/')) calls.push(req.url());
      });

      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page).toHaveTitle(`${title} — Patudos`);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

      const banner = page.getByRole('note');
      await expect(banner).toHaveText(DRAFT);
      await expect(banner).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
      await expect(
        page.getByText(/^Última atualização: \d{1,2} de [a-zç]+ de \d{4}/),
      ).toContainText(`Versão ${VERSION}`);

      // Every entry of "Nesta página" points at a section of the page.
      const contents = page.getByRole('navigation', { name: 'Nesta página' });
      const hrefs = await contents
        .getByRole('link')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
      expect(hrefs.length).toBeGreaterThan(5);
      for (const href of hrefs) await expect(page.locator(`section${href}`)).toHaveCount(1);

      // Placeholders for the owner are highlighted.
      await expect(page.locator('main mark').first()).toBeVisible();

      await expectFooter(page);
      await page.waitForLoadState('networkidle');
      expect(calls).toEqual([]);
    });
  }

  test('/privacidade#apagar-conta shows the account deletion section', async ({ page }) => {
    await page.goto('/privacidade#apagar-conta');
    const section = page.locator('section#apagar-conta');
    await expect(section.getByRole('heading', { level: 2 })).toBeInViewport();
    await expect(section).toContainText('Patudos');
  });

  test('tables have captions and column headers', async ({ page }) => {
    await page.goto('/privacidade');
    const table = page.getByRole('table').first();
    await expect(table.locator('caption')).not.toBeEmpty();
    await expect(table.getByRole('columnheader').first()).toBeVisible();
  });

  test.describe('at phone width', () => {
    test.use({ viewport: { width: 360, height: 740 } });

    for (const { path } of LEGAL_PAGES)
      test(`${path} does not scroll sideways`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoPageScrollX(page);
      });

    test('tables become cards: the legal basis and retention are on screen', async ({ page }) => {
      await page.goto('/privacidade');
      const table = page.getByRole('table').first();
      // No sideways scroll inside the table box either.
      const overflow = await table.evaluate(
        (t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const cell = table.locator('td[data-label="Fundamento"]').first();
      await cell.scrollIntoViewIfNeeded();
      await expect(cell).toBeInViewport();
      // Still a table for screen readers.
      await expect(table.getByRole('columnheader', { name: 'Durante quanto tempo' })).toHaveCount(
        1,
      );
    });
  });
});

test.describe('site footer', () => {
  let alertSlug: string;
  let qrToken: string;

  test.beforeAll(async () => {
    [alertSlug, qrToken] = await Promise.all([seededAlertSlug(), seededQrToken()]);
  });

  const pages: [string, () => string][] = [
    ['home', () => '/'],
    ['alert page', () => `/a/${alertSlug}`],
    ['collar page', () => `/q/${qrToken}`],
    ['organization page', () => `/o/${ORG_SLUG}`],
  ];

  for (const [name, path] of pages)
    test(`is on the ${name}`, async ({ page }) => {
      // Photos and map tiles are external: wait for the document only.
      const res = await page.goto(path(), { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBe(200);
      await expectFooter(page);
    });

  test('is on the not-found page', async ({ page }) => {
    const res = await page.goto('/a/nao-existe-este-alerta', { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
    await expectFooter(page);
  });

  test('opens the privacy policy from an alert page', async ({ page }) => {
    await page.goto(`/a/${alertSlug}`, { waitUntil: 'domcontentloaded' });
    await footerNav(page).getByRole('link', { name: 'Política de privacidade' }).click();
    await expect(page).toHaveURL(/\/privacidade$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Política de privacidade' }),
    ).toBeVisible();
  });

  test.describe('at phone width', () => {
    test.use({ viewport: { width: 360, height: 740 } });

    test('the home page with the footer does not scroll sideways', async ({ page }) => {
      await page.goto('/');
      await expectFooter(page);
      await expectNoPageScrollX(page);
    });
  });
});
