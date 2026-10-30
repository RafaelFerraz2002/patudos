import type { Alert, PublicQrPage } from '@patudos/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw NOT_FOUND;
  },
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9' }),
}));

const { getPublicQr, qrDescription, qrPageUrl, qrShare, qrTitle } = await import('./qr');

const OWNER = {
  id: '11111111-1111-4111-8111-111111111111',
  displayName: 'Ana Silva',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};

const page: PublicQrPage = {
  animal: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Bolinhas',
    species: 'DOG',
    breed: null,
    sex: 'MALE',
    size: 'MEDIUM',
    colors: ['BLACK', 'WHITE'],
    distinctiveMarks: null,
    photos: [],
    owner: OWNER,
  },
  activeAlert: null,
  appUrl: 'patudos://q/k3v9QpZx2LmN8rTb4WyD',
};

const alert = {
  lastSeenLocation: { lat: 41.1579, lng: -8.6291 },
} as unknown as Alert;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubEnv('PROXY_SHARED_SECRET', 'web-test-proxy-secret-0000');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('qrTitle', () => {
  it('names the animal and the collar', () => {
    expect(qrTitle(page)).toBe('Bolinhas — Coleira Patudos');
  });
});

describe('qrDescription', () => {
  it('asks the finder to warn the owner', () => {
    expect(qrDescription(page)).toBe(
      'Encontraste Bolinhas? Avisa o dono por esta página, sem precisares da app. O teu contacto só é mostrado ao dono.',
    );
  });

  it('says the animal is missing when there is an active alert, without coordinates', () => {
    const text = qrDescription({ ...page, activeAlert: alert });
    expect(text).toContain('Bolinhas está dado/a como desaparecido/a');
    expect(text).not.toMatch(/41[.,]1579|-8[.,]6291/);
    expect(text).not.toMatch(/\d+[.,]\d{3,}/);
  });
});

describe('qrShare', () => {
  it('shares nothing while the animal is not missing (the /q link stays private)', () => {
    expect(qrShare(page)).toBeNull();
  });

  it("shares the ACTIVE alert's public page, never the /q link", () => {
    const share = qrShare({
      ...page,
      activeAlert: {
        ...alert,
        publicSlug: 'bolinhas-ab12',
        shareUrl: 'https://patudos.test/a/bolinhas-ab12',
        lastSeenAt: '2026-10-28T10:00:00.000Z',
      },
    });
    expect(share).toMatchObject({
      url: 'https://patudos.test/a/bolinhas-ab12',
      posterHref: '/a/bolinhas-ab12/poster.pdf',
    });
    expect(share!.text).toContain('https://patudos.test/a/bolinhas-ab12');
    expect(share!.text).toContain('Bolinhas');
    expect(JSON.stringify(share)).not.toContain('/q/');
  });
});

describe('qrPageUrl', () => {
  it('builds the public URL from NEXT_PUBLIC_SITE_URL', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://patudos.pt/');
    expect(qrPageUrl('abc')).toBe('https://patudos.pt/q/abc');
  });
});

describe('getPublicQr', () => {
  it('fetches the page with the visitor ip and validates it', async () => {
    fetchMock.mockResolvedValue(Response.json(page));

    await expect(getPublicQr('tok-1')).resolves.toEqual(page);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/v1/public/qr/tok-1');
    expect(new Headers(init?.headers).get('x-forwarded-for')).toBe('203.0.113.9');
  });

  it('turns a 404 into the not-found page', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { statusCode: 404, code: 'QR_NOT_FOUND', message: 'QR code not found' },
        { status: 404 },
      ),
    );

    await expect(getPublicQr('tok-gone')).rejects.toBe(NOT_FOUND);
  });

  it('rethrows other API errors', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ statusCode: 500, code: 'INTERNAL', message: 'boom' }, { status: 500 }),
    );

    await expect(getPublicQr('tok-err')).rejects.toMatchObject({ statusCode: 500 });
  });
});
