import { useSession } from '@/auth/session-store';
import { authedFetch } from './authed-fetch';
import { apiFetch } from './client';
import { qrApi } from './qr';

jest.mock('./authed-fetch', () => ({ authedFetch: jest.fn() }));
jest.mock('./client', () => ({
  apiFetch: jest.fn(),
  getApiBaseUrl: () => 'http://api.test',
  ApiClientError: class extends Error {},
}));
jest.mock('@/auth/user-storage', () => ({
  userStorage: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

const authedFetchMock = authedFetch as jest.MockedFunction<typeof authedFetch>;
const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

beforeEach(() => {
  authedFetchMock.mockReset();
  apiFetchMock.mockReset();
  authedFetchMock.mockResolvedValue(undefined);
  apiFetchMock.mockResolvedValue(undefined);
});

describe('qrApi', () => {
  it('builds the owner calls (always with the bearer)', async () => {
    useSession.setState({ status: 'signedOut', tokens: null });
    await qrApi.info('an1');
    await qrApi.regenerate('an1');
    await qrApi.scans('an1');
    await qrApi.scans('an1', 'c/1');
    expect(authedFetchMock.mock.calls.map(([path, opts]) => [path, opts?.method])).toEqual([
      ['/v1/animals/an1/qr', undefined],
      ['/v1/animals/an1/qr/regenerate', 'POST'],
      ['/v1/animals/an1/qr/scans', undefined],
      ['/v1/animals/an1/qr/scans?cursor=c%2F1', undefined],
    ]);
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('reads the public page anonymously and encodes the token', async () => {
    useSession.setState({ status: 'signedOut', tokens: null });
    await qrApi.publicPage('ab/c');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/public/qr/ab%2Fc', expect.anything());
    expect(authedFetchMock).not.toHaveBeenCalled();
  });

  it('prefixes the API base URL to the tag paths', () => {
    expect(qrApi.absoluteUrl('/v1/animals/an1/qr.pdf')).toBe(
      'http://api.test/v1/animals/an1/qr.pdf',
    );
  });
});
