import type { NearbyPlacePage } from '@patudos/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchNearbyPlaces,
  getNearbyPlaces,
  nearbyPlacesPath,
  PLACES_SSR_TIMEOUT_MS,
} from './places';

const SECRET = 'web-test-proxy-secret-0000';
const page: NearbyPlacePage = {
  items: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      source: 'OSM',
      kind: 'VET',
      name: 'Clínica Veterinária Exemplo da Boavista',
      addressText: 'Avenida do Exemplo, 300, Porto',
      location: { lat: 41.16, lng: -8.64 },
      phone: '+351200000101',
      website: null,
      openingHours: 'Mo-Fr 09:00-19:00',
      distanceKm: 1.2,
      org: null,
    },
  ],
  nextCursor: null,
};

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubEnv('PROXY_SHARED_SECRET', SECRET);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('nearbyPlacesPath', () => {
  it('rounds the point to 3 decimals and asks for the guidance radius and 5 items', () => {
    expect(nearbyPlacesPath({ lat: 41.157_949, lng: -8.629_149 })).toBe(
      '/v1/places/nearby?lat=41.158&lng=-8.629&radiusKm=50&limit=5',
    );
  });
});

describe('fetchNearbyPlaces', () => {
  it('calls the API with the proxy headers and validates the page', async () => {
    fetchMock.mockResolvedValue(json(200, page));

    await expect(fetchNearbyPlaces({ lat: 41.15, lng: -8.62 }, '203.0.113.9')).resolves.toEqual(
      page,
    );

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      'http://api.test/v1/places/nearby?lat=41.15&lng=-8.62&radiusKm=50&limit=5',
    );
    const headers = new Headers(init?.headers);
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(headers.get('x-patudos-proxy-secret')).toBe(SECRET);
  });
});

describe('getNearbyPlaces', () => {
  it('returns the page', async () => {
    fetchMock.mockResolvedValue(json(200, page));
    await expect(getNearbyPlaces({ lat: 41.15, lng: -8.62 }, undefined)).resolves.toEqual(page);
  });

  it.each([
    ['an API error', () => json(429, { statusCode: 429, code: 'RATE_LIMITED', message: 'x' })],
    ['an unexpected body', () => json(200, { items: [{ id: 'nope' }], nextCursor: null })],
  ])('answers null on %s and logs without the coordinates', async (_, response) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockResolvedValue(response());

    await expect(getNearbyPlaces({ lat: 41.157_949, lng: -8.629_149 }, undefined)).resolves.toBe(
      null,
    );

    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(logged).not.toMatch(/41\.15|8\.62/);
  });

  it('gives up after a short timeout, so a slow lookup never holds the alert page', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        }),
    );
    vi.useFakeTimers();
    try {
      const pending = getNearbyPlaces({ lat: 41.15, lng: -8.62 }, undefined);
      await vi.advanceTimersByTimeAsync(PLACES_SSR_TIMEOUT_MS);
      await expect(pending).resolves.toBe(null);
    } finally {
      vi.useRealTimers();
    }
  });

  it('answers null when the API cannot be reached', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(getNearbyPlaces({ lat: 41.15, lng: -8.62 }, undefined)).resolves.toBe(null);
  });
});
