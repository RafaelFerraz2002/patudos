import { expect, test, type Page } from '@playwright/test';

/**
 * Public organization page (/o/[slug]) against the seeded data (fixed slugs, spec §10). The
 * NIF and the account email are read through the admin API so the test can prove the page
 * never shows them.
 */
const API_URL = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3000';
const ADMIN = { email: 'ana.silva@patudos.dev', password: 'patudos123' };
const VERIFIED_SLUG = 'associacao-patas-de-exemplo';
const VERIFIED_NAME = 'Associação Patas de Exemplo';
const PENDING_SLUG = 'canil-municipal-de-exemplo';

interface AdminOrganization {
  id: string;
  publicSlug: string;
  nif: string | null;
  phone: string;
  location: { lat: number; lng: number };
  requester: { id: string; email: string };
}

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

/** Set by <HydrationMarker /> in the root layout once React has hydrated the page. */
async function waitForHydration(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === '1');
}

test.describe('organization page', () => {
  let seeded: AdminOrganization;

  test.beforeAll(async () => {
    const login = await api<{ tokens: { accessToken: string } }>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(ADMIN),
    });
    const token = login.tokens.accessToken;
    const verified = await api<{ items: AdminOrganization[] }>(
      '/v1/admin/organizations?status=VERIFIED&limit=50',
      {},
      token,
    );
    const org = verified.items.find((o) => o.publicSlug === VERIFIED_SLUG);
    if (!org) throw new Error(`${VERIFIED_SLUG} is not VERIFIED: run \`pnpm seed\` first`);
    seeded = org;
  });

  test('shows the verified organization, its contacts, map and animals', async ({ page }) => {
    const res = await page.goto(`/o/${VERIFIED_SLUG}`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);
    await waitForHydration(page);

    await expect(page).toHaveTitle(`${VERIFIED_NAME} — Patudos`);
    await expect(page.getByRole('heading', { level: 1, name: VERIFIED_NAME })).toBeVisible();
    await expect(page.locator('.org-kind').getByText('Verificado')).toBeVisible();
    await expect(page.getByText(/Verificada pela equipa Patudos a \d+ de /)).toBeVisible();
    await expect(page.locator('.org-kind').getByText('Associação')).toBeVisible();

    await expect(page.getByRole('link', { name: 'Ligar' })).toHaveAttribute(
      'href',
      `tel:${seeded.phone}`,
    );
    const website = page.getByRole('link', { name: /^Site/ });
    await expect(website).toHaveAttribute('href', /^https:\/\/example\.org\//);
    await expect(website).toHaveAttribute('target', '_blank');
    await expect(website).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    await expect(page.getByRole('link', { name: /^Como chegar/ })).toHaveAttribute(
      'href',
      `https://www.google.com/maps/dir/?api=1&destination=${seeded.location.lat},${seeded.location.lng}`,
    );
    await expect(page.getByRole('link', { name: 'Abrir na app' })).toHaveAttribute(
      'href',
      `patudos://organizations/${VERIFIED_SLUG}`,
    );

    // Opening hours keep their line breaks.
    await expect(page.locator('.org-hours li')).toHaveCount(2);

    await expect(
      page.getByRole('region', { name: `Mapa com o local de ${VERIFIED_NAME}` }),
    ).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);

    await expect(page.getByRole('heading', { level: 2, name: 'Animais recolhidos' })).toBeVisible();
    const found = page.locator('.org-found__item');
    await expect(found.first()).toBeVisible();
    await expect(found.first()).toContainText(`Está em ${VERIFIED_NAME}`);

    // Private data never reaches the page.
    const text = await page.locator('body').innerText();
    expect(seeded.nif).toBeTruthy();
    expect(text).not.toContain(seeded.nif!);
    expect(text).not.toContain(seeded.requester.email);
    const html = await page.content();
    expect(html).not.toContain(seeded.nif!);
    expect(html).not.toContain(seeded.requester.id);
  });

  test('is indexable and has an Open Graph image', async ({ page, request }) => {
    await page.goto(`/o/${VERIFIED_SLUG}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      `${VERIFIED_NAME} — Patudos`,
    );
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(image).toBeTruthy();

    const og = await request.get(new URL(image!).pathname + new URL(image!).search);
    expect(og.status()).toBe(200);
    expect(og.headers()['content-type']).toContain('image/png');
  });

  test('an organization still under review answers 404', async ({ page }) => {
    const res = await page.goto(`/o/${PENDING_SLUG}`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
  });

  test('an unknown slug answers 404', async ({ page }) => {
    const res = await page.goto('/o/nao-existe-playwright', { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(404);
  });
});
