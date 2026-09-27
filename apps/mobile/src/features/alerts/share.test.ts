import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSession } from '@/auth/session-store';
import { buildShareContent, downloadAndSharePoster, SharingUnavailableError } from './share';

jest.mock('expo-file-system', () => {
  const FileMock = jest.fn().mockImplementation((_dir: unknown, name: string) => ({
    uri: `file:///cache/${name}`,
  }));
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

const pt: Record<string, string> = {
  'alerts.detail.shareText': 'Ajuda a encontrar {{name}}! Visto pela última vez: {{when}}. {{url}}',
  'social.time.hours': 'há {{count}} h',
};
const t = (key: string, options: Record<string, unknown> = {}) =>
  (pt[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options[name]));

const alert = {
  animal: { name: 'Bolinhas' },
  lastSeenAt: '2026-09-26T09:00:00.000Z',
  shareUrl: 'https://patudos.pt/a/bolinhas-x1',
} as Parameters<typeof buildShareContent>[0];
const now = new Date('2026-09-26T12:00:00.000Z');

describe('buildShareContent', () => {
  it('puts the name, the relative last-seen time and the link in the message on Android', () => {
    expect(buildShareContent(alert, { t, now, locale: 'pt-PT', platform: 'android' })).toEqual({
      message:
        'Ajuda a encontrar Bolinhas! Visto pela última vez: há 3 h. https://patudos.pt/a/bolinhas-x1',
    });
  });

  it('passes the link separately on iOS', () => {
    expect(buildShareContent(alert, { t, now, locale: 'pt-PT', platform: 'ios' })).toEqual({
      message: 'Ajuda a encontrar Bolinhas! Visto pela última vez: há 3 h.',
      url: 'https://patudos.pt/a/bolinhas-x1',
    });
  });
});

describe('downloadAndSharePoster', () => {
  const sharing = Sharing as jest.Mocked<typeof Sharing>;
  const download = (File as unknown as { downloadFileAsync: jest.Mock }).downloadFileAsync;

  beforeEach(() => {
    jest.clearAllMocks();
    useSession.setState({
      status: 'signedIn',
      tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    });
  });

  it('downloads the PDF with the bearer token and opens the share sheet', async () => {
    sharing.isAvailableAsync.mockResolvedValue(true);
    download.mockResolvedValue({ uri: 'file:///cache/patudos-cartaz-a1.pdf' });

    await expect(downloadAndSharePoster('a1', 'Cartaz')).resolves.toBe(
      'file:///cache/patudos-cartaz-a1.pdf',
    );
    expect(download).toHaveBeenCalledWith(
      'http://api.test/v1/alerts/a1/poster.pdf',
      expect.objectContaining({ uri: 'file:///cache/patudos-cartaz-a1.pdf' }),
      { headers: { authorization: 'Bearer tok' }, idempotent: true },
    );
    expect(sharing.shareAsync).toHaveBeenCalledWith(
      'file:///cache/patudos-cartaz-a1.pdf',
      expect.objectContaining({ mimeType: 'application/pdf', dialogTitle: 'Cartaz' }),
    );
  });

  it('refreshes an expired token once and retries the download', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tokens: { accessToken: 'tok2', accessExpiresIn: 900, refreshToken: 's'.repeat(30) },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    sharing.isAvailableAsync.mockResolvedValue(true);
    download
      .mockRejectedValueOnce(new Error('Unable to download a file: response has status 401'))
      .mockResolvedValueOnce({ uri: 'file:///cache/patudos-cartaz-a1.pdf' });

    await expect(downloadAndSharePoster('a1', 'Cartaz')).resolves.toBe(
      'file:///cache/patudos-cartaz-a1.pdf',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[1][2]).toEqual({
      headers: { authorization: 'Bearer tok2' },
      idempotent: true,
    });
  });

  it('fails early when the device cannot share', async () => {
    sharing.isAvailableAsync.mockResolvedValue(false);
    await expect(downloadAndSharePoster('a1', 'Cartaz')).rejects.toBeInstanceOf(
      SharingUnavailableError,
    );
    expect(download).not.toHaveBeenCalled();
  });
});
