import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const SLUG = 'bolinhas-ab12';
const ctx = { params: Promise.resolve({ slug: SLUG }) };
const SECRET = 'web-test-proxy-secret-0000';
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

describe('GET /a/[slug]/poster.pdf', () => {
  it('asks the API on behalf of the visitor and passes the PDF and its cache header through', async () => {
    fetchMock.mockResolvedValue(
      new Response('%PDF-1.7', {
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'inline; filename="patudos-bolinhas.pdf"',
          'cache-control': 'public, max-age=60',
          'x-internal': 'dropped',
        },
      }),
    );

    const res = await GET(
      new Request(`http://web.test/a/${SLUG}/poster.pdf`, {
        headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
      }),
      ctx,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.has('x-internal')).toBe(false);
    expect(await res.text()).toBe('%PDF-1.7');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`http://api.test/v1/public/alerts/${SLUG}/poster.pdf`);
    const sent = new Headers(init?.headers);
    expect(sent.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(sent.get('x-patudos-proxy-secret')).toBe(SECRET);
  });

  it('answers 502 UPSTREAM when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const res = await GET(new Request(`http://web.test/a/${SLUG}/poster.pdf`), ctx);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: 'UPSTREAM' });
  });
});
