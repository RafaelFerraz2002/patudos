import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { meApi } from '@/api/auth';
import { exportMyData, SharingUnavailableError } from './export-data';

const mockWrite = jest.fn();
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((_dir: unknown, name: string) => ({
    uri: `file:///cache/${name}`,
    write: mockWrite,
  })),
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('@/api/auth', () => ({ meApi: { export: jest.fn() } }));

const sharing = Sharing as jest.Mocked<typeof Sharing>;
const api = meApi as jest.Mocked<typeof meApi>;

beforeEach(() => jest.clearAllMocks());

describe('exportMyData', () => {
  it('writes the JSON to the cache and opens the share sheet', async () => {
    sharing.isAvailableAsync.mockResolvedValue(true);
    sharing.shareAsync.mockResolvedValue();
    api.export.mockResolvedValue({ user: { email: 'ana@example.com' }, animals: [] });

    const uri = await exportMyData('Os meus dados');

    expect(File).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringMatching(/^patudos-export-\d{4}-\d{2}-\d{2}\.json$/),
    );
    expect(mockWrite).toHaveBeenCalledWith(
      JSON.stringify({ user: { email: 'ana@example.com' }, animals: [] }, null, 2),
    );
    expect(sharing.shareAsync).toHaveBeenCalledWith(
      uri,
      expect.objectContaining({ mimeType: 'application/json', dialogTitle: 'Os meus dados' }),
    );
    expect(uri).toMatch(/^file:\/\/\/cache\/patudos-export-/);
  });

  it('fails fast without calling the API when sharing is unavailable', async () => {
    sharing.isAvailableAsync.mockResolvedValue(false);
    await expect(exportMyData('x')).rejects.toBeInstanceOf(SharingUnavailableError);
    expect(api.export).not.toHaveBeenCalled();
  });
});
