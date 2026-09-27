import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSession } from '@/auth/session-store';
import { SharingUnavailableError } from '@/features/alerts/share';
import { downloadAndShareQrTag, downloadQrPng, evictQrPng } from './share';

const mockFiles: Record<string, { exists: boolean; delete: jest.Mock }> = {};
jest.mock('expo-file-system', () => {
  const FileMock = jest.fn().mockImplementation((_dir: unknown, name: string) => {
    const state = mockFiles[name] ?? { exists: false, delete: jest.fn() };
    return { uri: `file:///cache/${name}`, exists: state.exists, delete: state.delete };
  });
  Object.assign(FileMock, { downloadFileAsync: jest.fn() });
  return { Paths: { cache: { uri: 'file:///cache/' } }, File: FileMock };
});
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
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

const sharing = Sharing as jest.Mocked<typeof Sharing>;
const download = (File as unknown as { downloadFileAsync: jest.Mock }).downloadFileAsync;

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockFiles)) delete mockFiles[key];
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
  });
});

describe('downloadAndShareQrTag', () => {
  it('downloads the tag PDF with the bearer token and opens the share sheet', async () => {
    sharing.isAvailableAsync.mockResolvedValue(true);
    download.mockResolvedValue({ uri: 'file:///cache/patudos-coleira-an1.pdf' });

    await expect(downloadAndShareQrTag('an1', '/v1/animals/an1/qr.pdf', 'Chapa')).resolves.toBe(
      'file:///cache/patudos-coleira-an1.pdf',
    );
    expect(download).toHaveBeenCalledWith(
      'http://api.test/v1/animals/an1/qr.pdf',
      expect.objectContaining({ uri: 'file:///cache/patudos-coleira-an1.pdf' }),
      { headers: { authorization: 'Bearer tok' }, idempotent: true },
    );
    expect(sharing.shareAsync).toHaveBeenCalledWith(
      'file:///cache/patudos-coleira-an1.pdf',
      expect.objectContaining({ mimeType: 'application/pdf', dialogTitle: 'Chapa' }),
    );
  });

  it('refreshes an expired token once and retries the download', async () => {
    sharing.isAvailableAsync.mockResolvedValue(true);
    download
      .mockRejectedValueOnce(new Error('Unable to download a file: response has status: 401'))
      .mockResolvedValueOnce({ uri: 'file:///cache/patudos-coleira-an1.pdf' });
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tokens: { accessToken: 'tok2', accessExpiresIn: 900, refreshToken: 's'.repeat(30) },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    await expect(downloadAndShareQrTag('an1', '/v1/animals/an1/qr.pdf', 'Chapa')).resolves.toBe(
      'file:///cache/patudos-coleira-an1.pdf',
    );
    expect(download).toHaveBeenCalledTimes(2);
    expect(download.mock.calls[1][2]).toEqual({
      headers: { authorization: 'Bearer tok2' },
      idempotent: true,
    });
    expect(sharing.shareAsync).toHaveBeenCalledTimes(1);
  });

  it('fails early when the device cannot share', async () => {
    sharing.isAvailableAsync.mockResolvedValue(false);
    await expect(
      downloadAndShareQrTag('an1', '/v1/animals/an1/qr.pdf', 'Chapa'),
    ).rejects.toBeInstanceOf(SharingUnavailableError);
    expect(download).not.toHaveBeenCalled();
  });
});

describe('downloadQrPng', () => {
  it('downloads the PNG with the bearer into a per-token cache file', async () => {
    download.mockResolvedValue({ uri: 'file:///cache/qr-an1-t1.png' });
    await expect(downloadQrPng('an1', 't1', '/v1/animals/an1/qr.png')).resolves.toBe(
      'file:///cache/qr-an1-t1.png',
    );
    expect(download).toHaveBeenCalledWith(
      'http://api.test/v1/animals/an1/qr.png',
      expect.objectContaining({ uri: 'file:///cache/qr-an1-t1.png' }),
      { headers: { authorization: 'Bearer tok' }, idempotent: true },
    );
  });

  it('reuses a PNG already in the cache', async () => {
    mockFiles['qr-an1-t1.png'] = { exists: true, delete: jest.fn() };
    await expect(downloadQrPng('an1', 't1', '/v1/animals/an1/qr.png')).resolves.toBe(
      'file:///cache/qr-an1-t1.png',
    );
    expect(download).not.toHaveBeenCalled();
  });
});

describe('evictQrPng', () => {
  it('deletes the cached PNG of a token', () => {
    const remove = jest.fn();
    mockFiles['qr-an1-old.png'] = { exists: true, delete: remove };
    evictQrPng('an1', 'old');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('never throws when the cleanup fails', () => {
    mockFiles['qr-an1-old.png'] = {
      exists: true,
      delete: jest.fn(() => {
        throw new Error('io');
      }),
    };
    expect(() => evictQrPng('an1', 'old')).not.toThrow();
  });
});
