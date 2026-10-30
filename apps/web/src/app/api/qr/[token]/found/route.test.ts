import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const TOKEN = 'qr-test-token';
const ctx = { params: Promise.resolve({ token: TOKEN }) };
const SCAN_ID = '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f';
const validBody = {
  message: 'Está comigo, perto do Bolhão',
  contactPhone: '+351 912 345 678',
  location: { lat: 41.1496, lng: -8.6068 },
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://web.test/api/qr/${TOKEN}/found`, {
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

describe('POST /api/qr/[token]/found', () => {
  it('forwards the body and the visitor ip vouched by the proxy secret, and passes 201 through', async () => {
    fetchMock.mockResolvedValue(apiResponse(201, { id: SCAN_ID }));

    const res = await POST(request(validBody, { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }), ctx);

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: SCAN_ID });
    const call = forwarded();
    expect(call.url).toBe(`http://api.test/v1/public/qr/${TOKEN}/found`);
    expect(call.headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(call.headers.get('x-patudos-proxy-secret')).toBe(SECRET);
    expect(call.headers.get('content-type')).toBe('application/json');
    // The shared phone schema strips spaces before forwarding.
    expect(call.body).toEqual({ ...validBody, contactPhone: '+351912345678' });
  });

  it('anonymous: rejects a find with neither a phone nor a 10+ character message (CONTACT_REQUIRED)', async () => {
    for (const body of [{}, { message: 'Achei-o' }]) {
      const res = await POST(request(body), ctx);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ code: 'CONTACT_REQUIRED' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a phone alone, or a long enough message alone', async () => {
    fetchMock.mockImplementation(async () => apiResponse(201, { id: SCAN_ID }));
    expect((await POST(request({ contactPhone: '912 345 678' }), ctx)).status).toBe(201);
    expect((await POST(request({ message: 'Está comigo no café' }), ctx)).status).toBe(201);
  });

  it('encodes the token in the API path', async () => {
    fetchMock.mockResolvedValue(apiResponse(201, { id: SCAN_ID }));
    await POST(request(validBody), { params: Promise.resolve({ token: 'a/../b' }) });
    expect(forwarded().url).toBe('http://api.test/v1/public/qr/a%2F..%2Fb/found');
  });

  it('passes the honeypot through to the API and answers 204 without a body', async () => {
    fetchMock.mockResolvedValue(apiResponse(204));

    const res = await POST(request({ ...validBody, website: 'http://spam.example' }), ctx);

    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(forwarded().body.website).toBe('http://spam.example');
  });

  it('passes 404 QR_NOT_FOUND through (unknown or regenerated token)', async () => {
    const error = { statusCode: 404, code: 'QR_NOT_FOUND', message: 'QR code not found' };
    fetchMock.mockResolvedValue(apiResponse(404, error));

    const res = await POST(request(validBody), ctx);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(error);
  });

  it('passes API 422 errors through, keeping details', async () => {
    const error = {
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: [{ field: 'contactPhone', constraints: ['matches'] }],
    };
    fetchMock.mockResolvedValue(apiResponse(422, error));

    const res = await POST(request(validBody), ctx);

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual(error);
  });

  it('passes 429 through', async () => {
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
    const res = await POST(
      request({ message: 'x'.repeat(501), contactPhone: 'abc', location: { lat: 200, lng: 0 } }),
      ctx,
    );

    expect(res.status).toBe(422);
    const json = (await res.json()) as { details: { field: string }[] };
    expect(json.details.map((d) => d.field.split('.')[0]).sort()).toEqual([
      'contactPhone',
      'location',
      'message',
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 502 UPSTREAM when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const res = await POST(request(validBody), ctx);

    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: 'UPSTREAM' });
  });
});
