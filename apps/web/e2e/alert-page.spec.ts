import { expect, test, type Page } from '@playwright/test';

/**
 * Public alert page (/a/[slug]) against the seeded data. The seed's active alert in Porto is
 * found through the API, so the tests do not depend on a hard-coded slug.
 */
const API_URL = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3000';
const PORTO = { lat: 41.1579, lng: -8.6291 };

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

/** `YYYY-MM-DDTHH:mm` (datetime-local) in Europe/Lisbon, `minutes` ago. */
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
async function openSightingForm(page: Page) {
  await page.getByText('Vi este animal', { exact: true }).click();
  const form = page.getByRole('form', { name: 'Vi este animal' });
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Usar a minha localização' }).click();
  await expect(form.getByText(/Local marcado/)).toBeVisible();
  // The form pre-fills "now" when the <details> opens, but a click that lands before hydration
  // opens it without React's handler; fill the time explicitly (Lisbon, as the browser).
  await form.getByLabel('Quando o viste').fill(lisbonMinutesAgo(5));
  return form;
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
    await page.goto(`/a/${alert.publicSlug}`, { waitUntil: 'domcontentloaded' });
    const form = await openSightingForm(page);
    await form.getByLabel('Nota').fill(`Playwright e2e ${Date.now()}`);

    const response = page.waitForResponse(
      (r) => r.url().includes('/sightings') && r.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'Enviar avistamento' }).click();
    expect((await response).status()).toBe(201);
    await expect(
      form.getByText('Obrigado! O dono já foi avisado do teu avistamento.'),
    ).toBeVisible();

    await expect
      .poll(async () => (await publicAlert(alert.publicSlug)).sightingsCount)
      .toBe(before + 1);
  });

  test('a filled honeypot looks like success but stores nothing', async ({ page }) => {
    const before = (await publicAlert(alert.publicSlug)).sightingsCount;
    await page.goto(`/a/${alert.publicSlug}`, { waitUntil: 'domcontentloaded' });
    const form = await openSightingForm(page);
    await form.getByLabel('Nota').fill(`Playwright honeypot ${Date.now()}`);
    // Bots fill every input; the field is off-screen and aria-hidden, so set it directly.
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#sighting-website');
      if (!input) throw new Error('honeypot input not found');
      input.value = 'http://spam.example';
    });

    const response = page.waitForResponse(
      (r) => r.url().includes('/sightings') && r.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'Enviar avistamento' }).click();
    expect((await response).status()).toBe(204);
    await expect(
      form.getByText('Obrigado! O dono já foi avisado do teu avistamento.'),
    ).toBeVisible();

    expect((await publicAlert(alert.publicSlug)).sightingsCount).toBe(before);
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
