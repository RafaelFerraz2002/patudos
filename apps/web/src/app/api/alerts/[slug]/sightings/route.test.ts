import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const SLUG = 'bolinhas-ab12';
const ctx = { params: Promise.resolve({ slug: SLUG }) };
const validBody = {
  seenAt: '2026-09-26T10:00:00.000Z',
  location: { lat: 41.16, lng: -8.63 },
  note: 'perto do parque',
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://web.test/api/alerts/${SLUG}/sightings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function apiResponse(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

const SECRET = 'web-test-proxy-secret-0000';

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

function forwarded() {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0]!;
  return {
    url: String(url),
    headers: new Headers(init?.headers),
    body: JSON.parse(String(init?.body)) as Record<string, unknown>,
  };
}

describe('POST /api/alerts/[slug]/sightings', () => {
  it('forwards the body and the first X-Forwarded-For entry vouched by the proxy secret, and passes 201 through', async () => {
    fetchMock.mockResolvedValue(apiResponse(201, { id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' }));

    const res = await POST(request(validBody, { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }), ctx);

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' });
    const call = forwarded();
    expect(call.url).toBe(`http://api.test/v1/public/alerts/${SLUG}/sightings`);
    expect(call.headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(call.headers.get('x-patudos-proxy-secret')).toBe(SECRET);
    expect(call.headers.get('content-type')).toBe('application/json');
    expect(call.body).toEqual(validBody);
  });

  it('falls back to x-real-ip and omits the header when there is no client ip', async () => {
    fetchMock.mockResolvedValue(apiResponse(201, { id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' }));
    await POST(request(validBody, { 'x-real-ip': '198.51.100.7' }), ctx);
    expect(forwarded().headers.get('x-forwarded-for')).toBe('198.51.100.7');

    fetchMock.mockClear();
    await POST(request(validBody), ctx);
    expect(forwarded().headers.has('x-forwarded-for')).toBe(false);
    expect(forwarded().headers.has('x-patudos-proxy-secret')).toBe(false);
  });

  it('sends neither header without PROXY_SHARED_SECRET (the API would ignore the ip)', async () => {
    vi.stubEnv('PROXY_SHARED_SECRET', '');
    fetchMock.mockResolvedValue(apiResponse(201, { id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' }));
    await POST(request(validBody, { 'x-forwarded-for': '203.0.113.9' }), ctx);
    const { headers } = forwarded();
    expect(headers.has('x-forwarded-for')).toBe(false);
    expect(headers.has('x-patudos-proxy-secret')).toBe(false);
  });

  it('does not forward the ip when IP_FORWARD_ENABLED=false', async () => {
    vi.stubEnv('IP_FORWARD_ENABLED', 'false');
    fetchMock.mockResolvedValue(apiResponse(201, { id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' }));
    await POST(request(validBody, { 'x-forwarded-for': '203.0.113.9' }), ctx);
    expect(forwarded().headers.has('x-forwarded-for')).toBe(false);
    expect(forwarded().headers.has('x-patudos-proxy-secret')).toBe(false);
  });

  it('passes the honeypot through to the API and answers 204 without a body', async () => {
    fetchMock.mockResolvedValue(apiResponse(204));

    const res = await POST(request({ ...validBody, website: 'http://spam.example' }), ctx);

    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(forwarded().body.website).toBe('http://spam.example');
  });

  it('maps API 422 errors through, keeping details', async () => {
    const error = {
      statusCode: 422,
      code: 'ALERT_NOT_ACTIVE',
      message: 'Alert is not active',
    };
    fetchMock.mockResolvedValue(apiResponse(422, error));

    const res = await POST(request(validBody), ctx);

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual(error);
  });

  it('maps API 429 through', async () => {
    fetchMock.mockResolvedValue(
      apiResponse(429, { statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests' }),
    );

    const res = await POST(request(validBody), ctx);

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('rejects invalid JSON with 422 without calling the API', async () => {
    const res = await POST(request('{not json'), ctx);

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with field details', async () => {
    const res = await POST(request({ seenAt: 'yesterday', note: 'x' }), ctx);

    expect(res.status).toBe(422);
    const json = (await res.json()) as { details: { field: string; constraints: string[] }[] };
    expect(json.details.map((d) => d.field).sort()).toEqual(['location', 'seenAt']);
    expect(json.details[0]!.constraints.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers a future seenAt with the API code (SEEN_AT_IN_FUTURE), not a generic VALIDATION_ERROR', async () => {
    const res = await POST(request({ ...validBody, seenAt: '2099-01-01T00:00:00.000Z' }), ctx);

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ statusCode: 422, code: 'SEEN_AT_IN_FUTURE' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 502 UPSTREAM when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const res = await POST(request(validBody), ctx);

    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: 'UPSTREAM' });
  });
});
