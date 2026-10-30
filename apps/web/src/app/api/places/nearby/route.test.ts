import type { NearbyPlacePage } from '@patudos/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const SECRET = 'web-test-proxy-secret-0000';
const page: NearbyPlacePage = {
  items: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      source: 'ORG',
      kind: 'SHELTER',
      name: 'Associação Patas de Exemplo',
      addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
      location: { lat: 41.1525, lng: -8.6183 },
      phone: '+351200000001',
      website: null,
      openingHours: null,
      distanceKm: 0.3,
      org: {
        id: '33333333-3333-4333-8333-333333333333',
        publicSlug: 'associacao-patas-de-exemplo',
        name: 'Associação Patas de Exemplo',
        kind: 'ASSOCIATION',
        logo: null,
        verified: true,
      },
    },
  ],
  nextCursor: null,
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request('http://web.test/api/places/nearby', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const apiResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubEnv('PROXY_SHARED_SECRET', SECRET);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /api/places/nearby', () => {
  it('forwards the rounded point with the vouched visitor ip and answers the page, uncached', async () => {
    fetchMock.mockResolvedValue(apiResponse(200, page));

    const res = await POST(
      request(
        { lat: 41.157_949_9, lng: -8.629_149 },
        { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual(page);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    // Coordinates only travel in the server-to-server URL, cut to ~110 m (R11).
    expect(String(url)).toBe(
      'http://api.test/v1/places/nearby?lat=41.158&lng=-8.629&radiusKm=50&limit=5',
    );
    const headers = new Headers(init?.headers);
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(headers.get('x-patudos-proxy-secret')).toBe(SECRET);
  });

  it('rejects invalid JSON with 422 without calling the API', async () => {
    const res = await POST(request('{not json'));

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an out-of-range or missing coordinate with field details', async () => {
    const res = await POST(request({ lat: 91 }));

    expect(res.status).toBe(422);
    const body = (await res.json()) as { code: string; details: { field: string }[] };
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.details.map((d) => d.field).sort()).toEqual(['lat', 'lng']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [429, { statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests' }],
    [
      422,
      {
        statusCode: 422,
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: [{ field: 'lat', constraints: ['max'] }],
      },
    ],
  ])('passes an API %i through as it came', async (status, error) => {
    fetchMock.mockResolvedValue(apiResponse(status, error));

    const res = await POST(request({ lat: 41.15, lng: -8.62 }));

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(error);
  });

  it('answers 502 UPSTREAM when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const res = await POST(request({ lat: 41.15, lng: -8.62 }));

    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: 'UPSTREAM' });
  });

  it('answers 502 UPSTREAM when the API answers something that is not a page', async () => {
    fetchMock.mockResolvedValue(apiResponse(200, { items: 'nope' }));

    const res = await POST(request({ lat: 41.15, lng: -8.62 }));

    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: 'UPSTREAM' });
  });
});
