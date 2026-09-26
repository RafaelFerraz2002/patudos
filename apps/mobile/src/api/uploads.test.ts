import { useSession } from '@/auth/session-store';
import { ApiClientError } from './client';
import { prepareImage, UPLOAD_ERROR_CODES, uploadPhoto } from './uploads';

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

const mockUpload = jest.fn();
const mockState = { size: 12_345 };
jest.mock('expo-file-system', () => ({
  UploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get size() {
      return mockState.size;
    }
    upload(...args: unknown[]) {
      return mockUpload(...args);
    }
  },
}));

const mockResize = jest.fn();
const mockRender = jest.fn();
const mockSave = jest.fn();
const mockRelease = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const context = {
        resize: (...args: unknown[]) => {
          mockResize(...args);
          return context;
        },
        renderAsync: mockRender,
        release: mockRelease,
      };
      return context;
    }),
  },
}));

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const PHOTO_ID = '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60';
const ticket = {
  photoId: PHOTO_ID,
  uploadUrl: 'https://minio.test/incoming/abc?signature=1',
  headers: { 'content-type': 'image/jpeg', 'x-amz-meta-owner': 'me' },
  expiresAt: '2026-09-25T13:00:00.000Z',
};
const variant = { url: 'https://cdn.test/p.webp', width: 320, height: 240 };
const photo = { id: PHOTO_ID, thumb: variant, medium: variant, large: variant };

function renderedImage(width: number, height: number) {
  return { width, height, saveAsync: mockSave };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockState.size = 12_345;
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: null,
  });
  mockRender.mockResolvedValue(renderedImage(1200, 800));
  mockSave.mockResolvedValue({ uri: 'file:///cache/out.jpg', width: 1200, height: 800 });
  mockUpload.mockResolvedValue({ status: 200, body: '', headers: {} });
});

describe('prepareImage', () => {
  it('re-encodes without resizing when the image is small enough', async () => {
    const out = await prepareImage('file:///pick/a.heic', { width: 1200, height: 800 });
    expect(mockResize).not.toHaveBeenCalled();
    expect(mockRender).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalledWith({ compress: 0.8, format: 'jpeg' });
    expect(out).toEqual({ uri: 'file:///cache/out.jpg', width: 1200, height: 800 });
    expect(mockRelease).toHaveBeenCalled();
  });

  it('resizes the longest side to 1600 (probing dimensions when unknown)', async () => {
    mockRender.mockResolvedValue(renderedImage(3000, 4000));
    await prepareImage('file:///pick/tall.jpg');
    expect(mockRender).toHaveBeenCalledTimes(2);
    expect(mockResize).toHaveBeenCalledWith({ height: 1600 });

    mockResize.mockClear();
    await prepareImage('file:///pick/wide.jpg', { width: 4000, height: 3000 });
    expect(mockResize).toHaveBeenCalledWith({ width: 1600 });
  });
});

describe('uploadPhoto', () => {
  it('runs create → PUT → complete with the ticket data', async () => {
    fetchMock.mockResolvedValueOnce(json(201, ticket)).mockResolvedValueOnce(json(200, photo));
    const progress = jest.fn();

    const result = await uploadPhoto('file:///pick/a.jpg', {
      width: 100,
      height: 100,
      onProgress: progress,
    });

    expect(result).toEqual(photo);
    const [createUrl, createInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(createUrl).toBe('http://api.test/v1/uploads');
    expect(createInit.method).toBe('POST');
    expect(JSON.parse(createInit.body as string)).toEqual({
      contentType: 'image/jpeg',
      sizeBytes: 12_345,
    });
    expect((createInit.headers as Record<string, string>).authorization).toBe('Bearer tok');

    expect(mockUpload).toHaveBeenCalledTimes(1);
    const [putUrl, putOptions] = mockUpload.mock.calls[0] as [
      string,
      { httpMethod: string; headers: Record<string, string>; uploadType: number },
    ];
    expect(putUrl).toBe(ticket.uploadUrl);
    expect(putOptions.httpMethod).toBe('PUT');
    expect(putOptions.headers).toEqual(ticket.headers);
    expect(putOptions.uploadType).toBe(0);

    const [completeUrl, completeInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(completeUrl).toBe(`http://api.test/v1/uploads/${PHOTO_ID}/complete`);
    expect(completeInit.method).toBe('POST');
    expect(progress).toHaveBeenLastCalledWith(1);
  });

  it('throws an ApiClientError with a code when the PUT is rejected by storage', async () => {
    fetchMock.mockResolvedValueOnce(json(201, ticket));
    mockUpload.mockResolvedValue({ status: 403, body: 'denied', headers: {} });

    const err = await uploadPhoto('file:///pick/a.jpg', { width: 10, height: 10 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ code: UPLOAD_ERROR_CODES.UPLOAD_FAILED, statusCode: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('turns a network failure during the PUT into NETWORK_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(json(201, ticket));
    mockUpload.mockRejectedValue(new Error('socket closed'));
    await expect(
      uploadPhoto('file:///pick/a.jpg', { width: 10, height: 10 }),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });

  it('refuses files above the API limit before talking to the server', async () => {
    mockState.size = 16 * 1024 * 1024;
    await expect(
      uploadPhoto('file:///pick/a.jpg', { width: 10, height: 10 }),
    ).rejects.toMatchObject({
      code: UPLOAD_ERROR_CODES.FILE_TOO_LARGE,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces API errors from the create step', async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, { statusCode: 422, code: 'VALIDATION_ERROR', message: 'bad' }),
    );
    await expect(
      uploadPhoto('file:///pick/a.jpg', { width: 10, height: 10 }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(mockUpload).not.toHaveBeenCalled();
  });
});
