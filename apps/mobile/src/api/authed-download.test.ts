import type { AuthTokens } from '@patudos/shared';
import { File } from 'expo-file-system';
import { useSession } from '@/auth/session-store';
import { authedDownload, isUnauthorizedDownload } from './authed-download';

jest.mock('expo-file-system', () => {
  const FileMock = jest.fn();
  Object.assign(FileMock, { downloadFileAsync: jest.fn() });
  return { File: FileMock };
});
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

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;
const download = (File as unknown as { downloadFileAsync: jest.Mock }).downloadFileAsync;

const tokens: AuthTokens = {
  accessToken: 'old-access',
  accessExpiresIn: 900,
  refreshToken: 'r'.repeat(30),
};
const fresh: AuthTokens = {
  accessToken: 'new-access',
  accessExpiresIn: 900,
  refreshToken: 's'.repeat(30),
};
const destination = { uri: 'file:///cache/x.pdf' } as unknown as File;
const URL = 'http://api.test/v1/animals/an1/qr.pdf';
// What expo-file-system throws for a non-2xx response (Android wording).
const http401 = new Error('Unable to download a file: response has status: 401');

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockReset();
  useSession.setState({ status: 'signedIn', tokens, user: null });
});

describe('isUnauthorizedDownload', () => {
  it('recognises the Android and iOS 401 messages only', () => {
    expect(isUnauthorizedDownload(http401)).toBe(true);
    expect(
      isUnauthorizedDownload(new Error('Unable to download a file: response has status 401')),
    ).toBe(true);
    expect(
      isUnauthorizedDownload(new Error('Unable to download a file: response has status: 4010')),
    ).toBe(false);
    expect(
      isUnauthorizedDownload(new Error('Unable to download a file: response has status: 403')),
    ).toBe(false);
    expect(isUnauthorizedDownload('401')).toBe(false);
  });
});

describe('authedDownload', () => {
  it('downloads with the bearer token', async () => {
    download.mockResolvedValueOnce(destination);
    await expect(authedDownload(URL, destination)).resolves.toBe(destination);
    expect(download).toHaveBeenCalledWith(URL, destination, {
      headers: { authorization: 'Bearer old-access' },
      idempotent: true,
    });
  });

  it('on 401 refreshes the token once and retries with the new one', async () => {
    download.mockRejectedValueOnce(http401).mockResolvedValueOnce(destination);
    fetchMock.mockResolvedValueOnce(json(200, { tokens: fresh }));

    await expect(authedDownload(URL, destination)).resolves.toBe(destination);

    expect(download).toHaveBeenCalledTimes(2);
    expect(download.mock.calls[1]).toEqual([
      URL,
      destination,
      { headers: { authorization: 'Bearer new-access' }, idempotent: true },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useSession.getState().tokens).toEqual(fresh);
  });

  it('rethrows the 401 when the refresh is rejected (and signs out)', async () => {
    download.mockRejectedValueOnce(http401);
    fetchMock.mockResolvedValueOnce(
      json(401, { statusCode: 401, code: 'INVALID_REFRESH_TOKEN', message: 'no' }),
    );

    await expect(authedDownload(URL, destination)).rejects.toBe(http401);
    expect(download).toHaveBeenCalledTimes(1);
    expect(useSession.getState().status).toBe('signedOut');
  });

  it('does not refresh on other failures', async () => {
    const offline = new Error('Unable to download a file: timeout');
    download.mockRejectedValueOnce(offline);
    await expect(authedDownload(URL, destination)).rejects.toBe(offline);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledTimes(1);
  });
});
