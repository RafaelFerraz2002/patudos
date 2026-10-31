import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Collar QR page (/q/[token]) against the seeded data. The token of Bolinhas (Ana's dog, with an
 * active alert in the seed) is read through the owner API, so nothing is hard-coded; the finds
 * are checked through the owner's scans inbox.
 */
const API_URL = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3000';
const OWNER = { email: 'ana.silva@patudos.dev', password: 'patudos123' };
const ANIMAL_NAME = 'Bolinhas';
// The finds below leave a message and no phone: no promise that the owner will call.
const THANKS = `Obrigado! Enviámos o teu aviso ao dono de ${ANIMAL_NAME}. Sem telefone, ele só sabe o que escreveste na mensagem.`;

const GUIDANCE_TITLE = 'Leva-o a um veterinário para ler o microchip';
const SEEDED_ORG = { name: 'Associação Patas de Exemplo', href: '/o/associacao-patas-de-exemplo' };

interface QrInfo {
  token: string;
  scansCount: number;
}
interface QrScan {
  message: string | null;
  location: { lat: number; lng: number } | null;
}

let accessToken = '';
let animalId = '';

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}`);
  return (await res.json()) as T;
}

const qrInfo = () => api<QrInfo>(`/v1/animals/${animalId}/qr`);
const latestScans = async () =>
  (await api<{ items: QrScan[] }>(`/v1/animals/${animalId}/qr/scans`)).items;

/** Every test gets its own visitor IP: the anonymous find is limited per IP (5/h). */
async function useFreshVisitorIp(page: Page) {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  await page.setExtraHTTPHeaders({
    'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}`,
  });
}

/** Set by <HydrationMarker /> in the root layout once React has hydrated the page. */
async function waitForHydration(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === '1');
}

/** Photos and map tiles are external; wait for the document only. */
async function gotoQr(page: Page, token: string) {
  const res = await page.goto(`/q/${token}`, { waitUntil: 'domcontentloaded' });
  await waitForHydration(page);
  return res;
}

function foundForm(page: Page): Locator {
  return page.getByRole('form', { name: 'Encontrei este animal' });
}

/** "Se não conseguires falar com o dono": the nearest vets, loaded only on demand. */
function guidance(page: Page): Locator {
  return page.getByRole('region', { name: 'Se não conseguires falar com o dono' });
}

/** Around central Porto the seeded verified association comes first, with its badge. */
async function expectSeededPlaces(section: Locator) {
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

async function submitFound(page: Page, form: Locator): Promise<number> {
  const response = page.waitForResponse(
    (r) => r.url().includes('/found') && r.request().method() === 'POST',
  );
  await form.getByRole('button', { name: 'Avisar o dono' }).click();
  return (await response).status();
}

test.describe('collar QR page', () => {
  let token: string;

  test.beforeAll(async () => {
    const login = await api<{ tokens: { accessToken: string } }>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(OWNER),
    });
    accessToken = login.tokens.accessToken;
    const animals = await api<{ id: string; name: string }[]>('/v1/me/animals');
    const animal = animals.find((a) => a.name === ANIMAL_NAME);
    if (!animal) throw new Error(`${ANIMAL_NAME} not found: run \`pnpm seed\` first`);
    animalId = animal.id;
    token = (await qrInfo()).token;
  });

  test.beforeEach(async ({ page }) => {
    await useFreshVisitorIp(page);
  });

  test('renders the animal, the owner, the active alert banner and the form', async ({ page }) => {
    const res = await gotoQr(page, token);
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(`${ANIMAL_NAME} — Coleira Patudos`);
    await expect(page.getByRole('heading', { level: 1, name: ANIMAL_NAME })).toBeVisible();
    await expect(page.getByText('Dono/a: Ana Silva')).toBeVisible();

    await expect(page.locator('.banner')).toHaveText('DESAPARECIDO');
    // Bolinhas is male in the seed: the banner uses the gendered copy.
    await expect(page.getByText(`O ${ANIMAL_NAME} está dado como desaparecido`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver o alerta' })).toHaveAttribute(
      'href',
      /^\/a\/[^/#]+$/,
    );

    const form = foundForm(page);
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Mensagem para o dono')).toBeVisible();
    // No map until the finder asks for one.
    await expect(form.locator('.leaflet-container')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Abrir na app' })).toHaveAttribute(
      'href',
      `patudos://q/${token}`,
    );
  });

  test('"Escolher no mapa" loads the picker on demand', async ({ page }) => {
    await gotoQr(page, token);
    const form = foundForm(page);
    await form.getByRole('button', { name: 'Escolher no mapa' }).click();
    await expect(form.locator('.leaflet-container')).toBeVisible();
    await expect(form.getByRole('button', { name: 'Escolher no mapa' })).toHaveCount(0);
  });

  test('"Encontrei este animal" notifies the owner with the message and location', async ({
    page,
  }) => {
    const before = (await qrInfo()).scansCount;
    const message = `Playwright QR ${Date.now()}`;
    await gotoQr(page, token);
    const form = foundForm(page);
    await form.getByLabel('Mensagem para o dono').fill(message);
    await form.getByRole('button', { name: 'Usar a minha localização' }).click();
    await expect(form.getByText(/Local marcado/)).toBeVisible();
    await expect(form.locator('.leaflet-container')).toBeVisible();

    expect(await submitFound(page, form)).toBe(201);
    await expect(form.getByText(THANKS)).toBeVisible();
    await expect.poll(async () => (await qrInfo()).scansCount).toBe(before + 1);
    const scan = (await latestScans()).find((s) => s.message === message);
    expect(scan?.location?.lat).toBeCloseTo(41.1579, 3);
    // The point just sent fills the guidance list by itself.
    await expectSeededPlaces(guidance(page));
    await expect(
      guidance(page).getByRole('heading', { name: 'Mais perto do local que indicaste' }),
    ).toBeVisible();
  });

  test('the guidance waits for the finder, then lists the nearest vets around them', async ({
    page,
  }) => {
    await gotoQr(page, token);
    const section = guidance(page);
    await expect(section.getByRole('heading', { name: GUIDANCE_TITLE })).toBeVisible();
    await expect(section.getByRole('listitem')).toHaveCount(0);

    const response = page.waitForResponse(
      (r) => r.url().endsWith('/api/places/nearby') && r.request().method() === 'POST',
    );
    await section.getByRole('button', { name: 'Ver veterinários perto de mim' }).click();
    const res = await response;
    expect(res.status()).toBe(200);
    expect(res.request().postDataJSON()).toEqual({ lat: 41.158, lng: -8.629 });
    await expect(section.getByRole('listitem').first()).toBeVisible();
    await expectSeededPlaces(section);
    await expect(section.getByRole('heading', { name: 'Mais perto de ti' })).toBeVisible();
    // One "Usar a minha localização" on the page (the form's map); the guidance has its own name.
    await expect(page.getByRole('button', { name: 'Usar a minha localização' })).toHaveCount(1);
  });

  test('without the location permission the guidance explains what failed', async ({
    page,
    context,
  }) => {
    await context.clearPermissions();
    await gotoQr(page, token);
    const section = guidance(page);
    await section.getByRole('button', { name: 'Ver veterinários perto de mim' }).click();
    await expect(
      section.getByText(
        'Não conseguimos saber onde estás. Verifica a permissão de localização do navegador.',
      ),
    ).toBeVisible();
    await expect(section.getByRole('listitem')).toHaveCount(0);
  });

  test('a filled honeypot looks like success but stores no scan', async ({ page }) => {
    const before = (await qrInfo()).scansCount;
    const message = `Playwright QR honeypot ${Date.now()}`;
    await gotoQr(page, token);
    const form = foundForm(page);
    await form.getByLabel('Mensagem para o dono').fill(message);
    // Bots fill every input; the field is off-screen and aria-hidden, so set it directly.
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#found-website');
      if (!input) throw new Error('honeypot input not found');
      input.value = 'http://spam.example';
    });

    expect(await submitFound(page, form)).toBe(204);
    await expect(form.getByText(THANKS)).toBeVisible();
    expect((await qrInfo()).scansCount).toBe(before);
    expect((await latestScans()).some((s) => s.message === message)).toBe(false);
  });

  test('"Vi este animal" opens the sighting form on the alert page', async ({ page }) => {
    await gotoQr(page, token);
    await page.getByRole('link', { name: 'Vi este animal' }).click();
    await expect(page).toHaveURL(/\/a\/[^/]+#avistamento$/);
    await waitForHydration(page);
    await expect(page.getByRole('form', { name: 'Vi este animal' })).toBeVisible();
  });

  test('an unknown token answers 404', async ({ page }) => {
    const res = await page.goto('/q/naoexisteplaywright00', { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
  });

  test('the old link answers 404 once the owner regenerates the code', async ({ page }) => {
    const old = token;
    token = (await api<QrInfo>(`/v1/animals/${animalId}/qr/regenerate`, { method: 'POST' })).token;
    expect(token).not.toBe(old);

    expect((await page.goto(`/q/${old}`, { waitUntil: 'domcontentloaded' }))?.status()).toBe(404);
    expect((await gotoQr(page, token))?.status()).toBe(200);
  });
});
