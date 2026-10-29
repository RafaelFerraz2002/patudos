import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const SLUG = 'bolinhas-ab12';
const ctx = { params: Promise.resolve({ slug: SLUG }) };
const ID = '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f';

function request(body: unknown) {
  return new Request(`http://web.test/api/alerts/${SLUG}/have-it`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubEnv('PROXY_SHARED_SECRET', 'web-test-proxy-secret-0000');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(
    async () =>
      new Response(JSON.stringify({ id: ID }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
  );
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /api/alerts/[slug]/have-it', () => {
  it('without a phone, a note under 10 characters is 422 CONTACT_REQUIRED (API not called)', async () => {
    const res = await POST(request({ note: 'Tenho-o' }), ctx);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: 'CONTACT_REQUIRED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards a short note with a phone, or a 10+ character note without one', async () => {
    expect(
      (await POST(request({ note: 'Tenho-o', contactPhone: '912 345 678' }), ctx)).status,
    ).toBe(201);
    expect((await POST(request({ note: 'Está comigo no café' }), ctx)).status).toBe(201);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      `http://api.test/v1/public/alerts/${SLUG}/have-it`,
    );
  });
});
