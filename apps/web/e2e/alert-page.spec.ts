import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Public alert page (/a/[slug]) against the seeded data. The seed's active alert in Porto is
 * found through the API, so the tests do not depend on a hard-coded slug.
 */
const API_URL = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3000';
const PORTO = { lat: 41.1579, lng: -8.6291 };
const THANKS = 'Obrigado! Enviámos o teu aviso ao dono.';
const GUIDANCE_TITLE = 'Leva-o a um veterinário para ler o microchip';
const SEEDED_ORG = { name: 'Associação Patas de Exemplo', href: '/o/associacao-patas-de-exemplo' };
// Joana's Nina (Lisboa) is the seed's FOUND alert.
const FOUND_OWNER = { email: 'joana.pereira@patudos.dev', password: 'patudos123' };

interface PublicAlert {
  publicSlug: string;
  status: string;
  sightingsCount: number;
  animal: { name: string };
}

async function apiJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return (await res.json()) as T;
}

async function seededAlert(): Promise<PublicAlert> {
  const page = await apiJson<{ items: PublicAlert[] }>(
    `/v1/alerts/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10`,
  );
  const alert = page.items.find((a) => a.status === 'ACTIVE');
  if (!alert) throw new Error('No active alert near Porto: run `pnpm seed` first');
  return alert;
}

/** The seed's FOUND alert, read through its owner's "my alerts". */
async function seededFoundAlertSlug(): Promise<string> {
  const login = await fetch(`${API_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(FOUND_OWNER),
  });
  if (!login.ok) throw new Error(`login → ${login.status}`);
  const { tokens } = (await login.json()) as { tokens: { accessToken: string } };
  const res = await fetch(`${API_URL}/v1/me/alerts`, {
    headers: { accept: 'application/json', authorization: `Bearer ${tokens.accessToken}` },
  });
  const { items } = (await res.json()) as { items: { status: string; publicSlug: string }[] };
  const found = items.find((a) => a.status === 'FOUND');
  if (!found) throw new Error('No FOUND alert for Joana: run `pnpm seed` first');
  return found.publicSlug;
}

/** The "Se não conseguires falar com o dono" section with the nearest vets and verified organizations. */
function guidance(page: Page): Locator {
  return page.getByRole('region', { name: 'Se não conseguires falar com o dono' });
}

/** The seeded verified association is the nearest place to the Porto alert, with its badge. */
async function expectSeededPlaces(section: Locator) {
  await expect(section.getByRole('listitem').first()).toBeVisible();
  const org = section.getByRole('link', { name: SEEDED_ORG.name, exact: true });
  await expect(org).toHaveAttribute('href', SEEDED_ORG.href);
  await expect(
    section
      .getByRole('listitem')
      // `has` is matched inside each item, so the inner locator starts from the page.
      .filter({ has: section.page().getByRole('link', { name: SEEDED_ORG.name, exact: true }) })
      .getByText('Verificado'),
  ).toBeVisible();
  await expect(
    section.getByRole('link', { name: /© contribuidores do OpenStreetMap/ }),
  ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
}

const publicAlert = (slug: string) =>
  apiJson<PublicAlert>(`/v1/public/alerts/${encodeURIComponent(slug)}`);

/**
 * Anonymous forms are rate limited per visitor IP (THROTTLE_PUBLIC_LIMIT per hour). The web
 * forwards the first X-Forwarded-For entry to the API, so every test run gets its own bucket.
 */
async function useFreshVisitorIp(page: Page) {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  await page.setExtraHTTPHeaders({
    'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}`,
  });
}

/** `YYYY-MM-DDTHH:mm` (the datetime-local format) in Europe/Lisbon, `minutes` ago. */
function lisbonMinutesAgo(minutes: number): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(Date.now() - minutes * 60_000))
    .replace(' ', 'T');
}

/**
 * Pages are awaited until DOMContentLoaded only: photos (S3_PUBLIC_ENDPOINT) and map tiles are
 * external and may be unreachable (e.g. S3_PUBLIC_ENDPOINT=http://10.0.2.2:9000 for the emulator).
 */
async function gotoAlert(page: Page, slug: string) {
  await page.goto(`/a/${slug}`, { waitUntil: 'domcontentloaded' });
}

/** Set by <HydrationMarker /> in the root layout once React has hydrated the page. */
async function waitForHydration(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === '1');
}

/** The open form: "Quando o viste" pre-filled with the current minute, then the location pinned. */
async function prepareSightingForm(page: Page): Promise<Locator> {
  const form = page.getByRole('form', { name: 'Vi este animal' });
  await expect(form).toBeVisible();
  const seenAt = form.getByLabel('Quando o viste');
  await expect(seenAt).not.toHaveValue('');
  expect([lisbonMinutesAgo(0), lisbonMinutesAgo(1)]).toContain(await seenAt.inputValue());
  await form.getByRole('button', { name: 'Usar a minha localização' }).click();
  await expect(form.getByText(/Local marcado/)).toBeVisible();
  return form;
}

async function openSightingForm(page: Page): Promise<Locator> {
  await waitForHydration(page);
  await page.getByText('Vi este animal', { exact: true }).click();
  return prepareSightingForm(page);
}

/** Submits and returns the status the route handler answered with. */
async function submitSighting(page: Page, form: Locator): Promise<number> {
  const response = page.waitForResponse(
    (r) => r.url().includes('/sightings') && r.request().method() === 'POST',
  );
  await form.getByRole('button', { name: 'Enviar avistamento' }).click();
  return (await response).status();
}

test.describe('public alert page', () => {
  let alert: PublicAlert;

  test.beforeAll(async () => {
    alert = await seededAlert();
  });

  test.beforeEach(async ({ page }) => {
    await useFreshVisitorIp(page);
  });

  test('renders the name, the status banner and the map', async ({ page }) => {
    const res = await page.goto(`/a/${alert.publicSlug}`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: alert.animal.name })).toBeVisible();
    await expect(page.locator('.banner')).toHaveText('DESAPARECIDO');
    const map = page.getByRole('region', { name: /mapa/i }).first();
    await expect(map).toBeVisible();
    await expect(map.locator('.leaflet-container')).toBeVisible();
  });

  test('"Vi este animal" submits a sighting and thanks the visitor', async ({ page }) => {
    const before = (await publicAlert(alert.publicSlug)).sightingsCount;
    await gotoAlert(page, alert.publicSlug);
    const form = await openSightingForm(page);
    await form.getByLabel('Nota').fill(`Playwright e2e ${Date.now()}`);

    expect(await submitSighting(page, form)).toBe(201);
    await expect(form.getByText(THANKS)).toBeVisible();
    await expect
      .poll(async () => (await publicAlert(alert.publicSlug)).sightingsCount)
      .toBe(before + 1);
  });

  test('"Vi este animal" opened before hydration still pre-fills and submits', async ({ page }) => {
    // Hold every JS chunk until the visitor has opened the form: the <details> then opens
    // natively and React's onToggle never runs for it.
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_next/static/**/*.js', async (route) => {
      await released;
      await route.continue();
    });

    const before = (await publicAlert(alert.publicSlug)).sightingsCount;
    await gotoAlert(page, alert.publicSlug);
    await page.getByText('Vi este animal', { exact: true }).click();
    await expect(page.getByRole('form', { name: 'Vi este animal' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.hydrated)).toBeUndefined();

    release();
    await waitForHydration(page);
    const form = await prepareSightingForm(page);
    await form.getByLabel('Nota').fill(`Playwright pre-hydration ${Date.now()}`);

    expect(await submitSighting(page, form)).toBe(201);
    await expect(form.getByText(THANKS)).toBeVisible();
    await expect
      .poll(async () => (await publicAlert(alert.publicSlug)).sightingsCount)
      .toBe(before + 1);
  });

  test('a filled honeypot looks like success but stores nothing', async ({ page }) => {
    const before = (await publicAlert(alert.publicSlug)).sightingsCount;
    await gotoAlert(page, alert.publicSlug);
    const form = await openSightingForm(page);
    await form.getByLabel('Nota').fill(`Playwright honeypot ${Date.now()}`);
    // Bots fill every input; the field is off-screen and aria-hidden, so set it directly.
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#sighting-website');
      if (!input) throw new Error('honeypot input not found');
      input.value = 'http://spam.example';
    });

    expect(await submitSighting(page, form)).toBe(204);
    await expect(form.getByText(THANKS)).toBeVisible();
    expect((await publicAlert(alert.publicSlug)).sightingsCount).toBe(before);
  });

  test('"Se não conseguires falar com o dono" lists the nearest vets and verified organizations', async ({
    page,
  }) => {
    await gotoAlert(page, alert.publicSlug);
    const section = guidance(page);
    await expect(section.getByRole('heading', { name: GUIDANCE_TITLE })).toBeVisible();
    await expect(section.getByText(/microchip obrigatório em Portugal/)).toBeVisible();
    // Rendered on the server around the alert's public point: no request from the browser.
    await expectSeededPlaces(section);
    // The distances are from the alert's last-seen point, and the title says so.
    await expect(
      section.getByRole('heading', { name: 'Mais perto do último local onde foi visto' }),
    ).toBeVisible();
    await expect(section.getByRole('link', { name: /^Como chegar a / }).first()).toHaveAttribute(
      'target',
      '_blank',
    );
  });

  test('"Ver veterinários perto de mim" redoes the list around the visitor', async ({ page }) => {
    await gotoAlert(page, alert.publicSlug);
    await waitForHydration(page);
    const section = guidance(page);
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/api/places/nearby') && r.request().method() === 'POST',
    );
    await section.getByRole('button', { name: 'Ver veterinários perto de mim' }).click();
    const res = await response;
    expect(res.status()).toBe(200);
    // The coordinates travel in the body only, already cut to ~110 m.
    expect(res.request().postDataJSON()).toEqual({ lat: 41.158, lng: -8.629 });
    await expectSeededPlaces(section);
    await expect(section.getByRole('heading', { name: 'Mais perto de ti' })).toBeVisible();
  });

  test('a FOUND alert has no guidance section', async ({ page }) => {
    const slug = await seededFoundAlertSlug();
    const res = await page.goto(`/a/${slug}`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);
    await expect(page.locator('.banner')).toBeVisible();
    await expect(page.getByText('Se não conseguires falar com o dono')).toHaveCount(0);
    await expect(page.getByText(GUIDANCE_TITLE)).toHaveCount(0);
  });

  test('an unknown slug answers 404', async ({ page }) => {
    const res = await page.goto('/a/nao-existe-playwright-000000', {
      waitUntil: 'domcontentloaded',
    });
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
  });
});
