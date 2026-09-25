import { z } from 'zod';
import { ApiClientError, apiFetch, getApiBaseUrl } from './client';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => fetchMock.mockReset());

describe('apiFetch', () => {
  it('uses EXPO_PUBLIC_API_URL and parses the response with the schema', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { status: 'ok' }));
    const result = await apiFetch('/health', { schema: z.object({ status: z.string() }) });
    expect(result).toEqual({ status: 'ok' });
    expect(fetchMock).toHaveBeenCalledWith(`${getApiBaseUrl()}/health`, expect.anything());
    expect(getApiBaseUrl()).toBe('http://api.test');
  });

  it('sends JSON bodies and bearer tokens', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, {}));
    await apiFetch('/things', { method: 'POST', body: { a: 1 }, token: 'tok' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
    expect(init.headers).toMatchObject({
      authorization: 'Bearer tok',
      'content-type': 'application/json',
    });
  });

  it('turns API errors into ApiClientError with the server code', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(404, { statusCode: 404, code: 'ANIMAL_NOT_FOUND', message: 'nope' }),
    );
    await expect(apiFetch('/animals/1')).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 404,
      code: 'ANIMAL_NOT_FOUND',
    });
  });

  it('maps network failures to NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const err = await apiFetch('/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect((err as ApiClientError).code).toBe('NETWORK_ERROR');
  });

  it('falls back to an HTTP_<status> code when the body is not an API error', async () => {
    fetchMock.mockResolvedValue(
      new Response('Bad Gateway', { status: 502, statusText: 'Bad Gateway' }),
    );
    await expect(apiFetch('/health')).rejects.toMatchObject({ code: 'HTTP_502', statusCode: 502 });
  });
});
