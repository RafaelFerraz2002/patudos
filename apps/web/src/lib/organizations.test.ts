import type { PublicOrganizationPage } from '@patudos/shared';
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

const {
  directionsUrl,
  formatPhone,
  foundReportAttributes,
  getPublicOrganization,
  heldAtLine,
  openingHoursLines,
  orgAppUrl,
  orgDescription,
  orgInitials,
  orgPageUrl,
  orgTitle,
  safeWebsite,
  telHref,
} = await import('./organizations');

const page: PublicOrganizationPage = {
  organization: {
    id: '33333333-3333-4333-8333-333333333333',
    publicSlug: 'associacao-patas-de-exemplo',
    kind: 'ASSOCIATION',
    name: 'Associação Patas de Exemplo',
    description: 'Associação fictícia.',
    addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
    location: { lat: 41.1525, lng: -8.6183 },
    phone: '+351200000001',
    website: 'https://example.org/patas-de-exemplo',
    contactEmail: 'geral@example.org',
    openingHours: 'Segunda a sexta: 10h–18h\nSábado: 10h–13h',
    logo: null,
    verifiedAt: '2026-10-30T03:12:17.797Z',
  },
  foundReports: [
    {
      id: '44444444-4444-4444-8444-444444444444',
      species: 'DOG',
      size: 'MEDIUM',
      colors: ['BLACK', 'WHITE'],
      sex: 'MALE',
      custody: 'WITH_ME',
      note: 'Muito meigo.',
      foundAt: '2026-10-30T00:11:57.646Z',
      photos: [],
    },
  ],
};
const org = page.organization;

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

describe('getPublicOrganization', () => {
  it('fetches the page with the visitor ip and validates it', async () => {
    fetchMock.mockResolvedValue(Response.json(page));

    await expect(getPublicOrganization('associacao-patas-de-exemplo')).resolves.toEqual(page);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/v1/public/organizations/associacao-patas-de-exemplo');
    const headers = new Headers(init?.headers);
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(headers.get('x-patudos-proxy-secret')).toBe('web-test-proxy-secret-0000');
  });

  it('encodes the slug', async () => {
    fetchMock.mockResolvedValue(Response.json(page));
    await getPublicOrganization('a/b?c');
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      'http://api.test/v1/public/organizations/a%2Fb%3Fc',
    );
  });

  it('turns a 404 (unknown, not verified or suspended) into the not-found page', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { statusCode: 404, code: 'ORG_NOT_FOUND', message: 'Organization not found' },
        { status: 404 },
      ),
    );

    await expect(getPublicOrganization('canil-municipal-de-exemplo')).rejects.toBe(NOT_FOUND);
  });

  it('rethrows other API errors', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ statusCode: 500, code: 'INTERNAL', message: 'boom' }, { status: 500 }),
    );

    await expect(getPublicOrganization('x-500')).rejects.toMatchObject({ statusCode: 500 });
  });

  it('rejects an answer that does not match the contract', async () => {
    fetchMock.mockResolvedValue(Response.json({ organization: { name: 'x' } }));
    await expect(getPublicOrganization('x-bad')).rejects.toThrow();
  });
});

describe('safeWebsite', () => {
  it('keeps http and https URLs', () => {
    expect(safeWebsite('https://example.org/patas')).toBe('https://example.org/patas');
    expect(safeWebsite('http://example.org')).toBe('http://example.org/');
  });

  it('drops anything that is not http(s)', () => {
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeWebsite('JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeWebsite('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeWebsite('ftp://example.org')).toBeNull();
    expect(safeWebsite('//example.org')).toBeNull();
    expect(safeWebsite('example.org')).toBeNull();
    expect(safeWebsite('')).toBeNull();
    expect(safeWebsite(null)).toBeNull();
  });
});

describe('openingHoursLines', () => {
  it('splits on line breaks (any style) and keeps the text as it is', () => {
    expect(openingHoursLines('Segunda a sexta: 10h–18h\r\nSábado: 10h–13h')).toEqual([
      'Segunda a sexta: 10h–18h',
      'Sábado: 10h–13h',
    ]);
  });

  it('trims lines and drops the empty ones', () => {
    expect(openingHoursLines('  Seg–Sex 9h–17h  \n\n\nDomingo fechado\n')).toEqual([
      'Seg–Sex 9h–17h',
      'Domingo fechado',
    ]);
  });

  it('leaves markup as plain text (React escapes it when rendering)', () => {
    expect(openingHoursLines('<b>9h</b>')).toEqual(['<b>9h</b>']);
  });

  it('returns no lines for missing or blank hours', () => {
    expect(openingHoursLines(null)).toEqual([]);
    expect(openingHoursLines(' \n ')).toEqual([]);
  });
});

describe('orgInitials', () => {
  it('uses the first letters of the first two significant words', () => {
    expect(orgInitials('Associação Patas de Exemplo')).toBe('AP');
    expect(orgInitials('Canil Municipal de Exemplo')).toBe('CM');
  });

  it('skips Portuguese connectors', () => {
    expect(orgInitials('Clínica da Estrela')).toBe('CE');
  });

  it('copes with one word and with odd spacing', () => {
    expect(orgInitials('  abrigo  ')).toBe('A');
    expect(orgInitials('Ó')).toBe('Ó');
  });
});

describe('page texts', () => {
  it('titles the page with the name', () => {
    expect(orgTitle(org)).toBe('Associação Patas de Exemplo — Patudos');
  });

  it('describes it by kind and address', () => {
    expect(orgDescription(org)).toBe('Associação · Rua do Exemplo, 100, 4000-000 Porto');
  });

  it('says where the animal is for WITH_ME reports and what was seen otherwise', () => {
    expect(heldAtLine(page.foundReports[0]!, org)).toBe('Está em Associação Patas de Exemplo');
    expect(heldAtLine({ ...page.foundReports[0]!, custody: 'SEEN_ON_STREET' }, org)).toBe(
      'Situação: Vi-o na rua',
    );
  });

  it('describes a found report without a breed', () => {
    expect(foundReportAttributes(page.foundReports[0]!)).toBe(
      'Cão · Médio · Preto, Branco · Macho',
    );
    expect(foundReportAttributes({ ...page.foundReports[0]!, sex: 'UNKNOWN' })).toBe(
      'Cão · Médio · Preto, Branco',
    );
  });
});

describe('links', () => {
  it('builds the directions link to the exact point', () => {
    expect(directionsUrl({ lat: 41.1525, lng: -8.6183 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=41.1525,-8.6183',
    );
  });

  it('dials the stored number without spaces', () => {
    expect(telHref('+351200000001')).toBe('tel:+351200000001');
    expect(telHref('+351 200 000 001')).toBe('tel:+351200000001');
  });

  it('shows Portuguese numbers in groups of three', () => {
    expect(formatPhone('+351200000001')).toBe('+351 200 000 001');
    expect(formatPhone('+44 20 7946 0000')).toBe('+44 20 7946 0000');
  });

  it('opens the profile in the app', () => {
    expect(orgAppUrl('associacao-patas-de-exemplo')).toBe(
      'patudos://organizations/associacao-patas-de-exemplo',
    );
  });

  it('builds the canonical URL from NEXT_PUBLIC_SITE_URL', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://patudos.pt/');
    expect(orgPageUrl('associacao-patas-de-exemplo')).toBe(
      'https://patudos.pt/o/associacao-patas-de-exemplo',
    );
  });
});
