/* eslint-disable @typescript-eslint/no-require-imports */
const CLIENT_ID = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';

const mockNative = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(async () => true),
  signIn: jest.fn(),
  signOut: jest.fn(async () => null),
  revokeAccess: jest.fn(async () => null),
};
const mockStatus = {
  SIGN_IN_CANCELLED: '12501',
  IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  SIGN_IN_REQUIRED: '4',
};
const mockLoaded = jest.fn();

jest.mock('@react-native-google-signin/google-signin', () => {
  mockLoaded();
  return {
    GoogleSignin: mockNative,
    statusCodes: mockStatus,
    isErrorWithCode: (e: unknown) => typeof e === 'object' && e !== null && 'code' in e,
  };
});

type GoogleApi = typeof import('./google');
const ORIGINAL = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

/** A fresh copy of the module (it remembers the configured client ID). */
function load(): GoogleApi {
  let mod!: GoogleApi;
  jest.isolateModules(() => {
    mod = require('./google');
  });
  return mod;
}

const nativeError = (code: string) => Object.assign(new Error(`native ${code}`), { code });

beforeEach(() => {
  jest.clearAllMocks();
  mockNative.hasPlayServices.mockResolvedValue(true);
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = CLIENT_ID;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  else process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = ORIGINAL;
});

describe('googleWebClientId', () => {
  it('is null without the variable, or with something that is not a client ID', () => {
    const { googleWebClientId } = load();
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    expect(googleWebClientId()).toBeNull();
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = '   ';
    expect(googleWebClientId()).toBeNull();
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'GOCSPX-some-secret';
    expect(googleWebClientId()).toBeNull();
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = ` ${CLIENT_ID} `;
    expect(googleWebClientId()).toBe(CLIENT_ID);
  });
});

describe('without the variable', () => {
  it('never imports the native package', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    const google = load();
    await expect(google.signInWithGoogle()).rejects.toMatchObject({ kind: 'failed' });
    await google.signOutOfGoogle();
    await google.revokeGoogleAccess();
    expect(mockLoaded).not.toHaveBeenCalled();
    expect(mockNative.configure).not.toHaveBeenCalled();
    expect(mockNative.signOut).not.toHaveBeenCalled();
  });
});

describe('signInWithGoogle', () => {
  it('returns the ID token and email; configures once with the web client ID only', async () => {
    mockNative.signIn.mockResolvedValue({
      type: 'success',
      data: { idToken: 'id-token-xyz', user: { email: 'marta@gmail.com', name: 'Marta Sousa' } },
    });
    const google = load();
    await expect(google.signInWithGoogle()).resolves.toEqual({
      idToken: 'id-token-xyz',
      email: 'marta@gmail.com',
      name: 'Marta Sousa',
    });
    await google.signInWithGoogle();
    expect(mockNative.configure).toHaveBeenCalledTimes(1);
    expect(mockNative.configure).toHaveBeenCalledWith({ webClientId: CLIENT_ID });
    expect(mockNative.hasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
  });

  // The legacy SDK returns the last account without the chooser until signOut (review CODE-2,
  // PROD-3): after a refused account, or before deleting, the person always picks again.
  it('forgets the previous Google account first, so the chooser always opens', async () => {
    const order: string[] = [];
    mockNative.signOut.mockImplementationOnce(async () => {
      order.push('signOut');
      return null;
    });
    mockNative.signIn.mockImplementationOnce(async () => {
      order.push('signIn');
      return { type: 'success', data: { idToken: 'id-token-xyz', user: { email: 'a@gmail.com' } } };
    });
    await expect(load().signInWithGoogle()).resolves.toMatchObject({ name: null });
    expect(order).toEqual(['signOut', 'signIn']);
  });

  it('a failed signOut does not stop the sign-in', async () => {
    mockNative.signOut.mockRejectedValueOnce(new Error('nothing to sign out'));
    mockNative.signIn.mockResolvedValueOnce({
      type: 'success',
      data: { idToken: 'id-token-xyz', user: { email: 'a@gmail.com' } },
    });
    await expect(load().signInWithGoogle()).resolves.toMatchObject({ idToken: 'id-token-xyz' });
  });

  it('a cancelled chooser (response or error code) and a sign-in in progress → null', async () => {
    const google = load();
    mockNative.signIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
    await expect(google.signInWithGoogle()).resolves.toBeNull();
    mockNative.signIn.mockRejectedValueOnce(nativeError(mockStatus.SIGN_IN_CANCELLED));
    await expect(google.signInWithGoogle()).resolves.toBeNull();
    mockNative.signIn.mockRejectedValueOnce(nativeError(mockStatus.IN_PROGRESS));
    await expect(google.signInWithGoogle()).resolves.toBeNull();
  });

  it('Play services missing and a developer error are distinct failures', async () => {
    const google = load();
    mockNative.hasPlayServices.mockRejectedValueOnce(
      nativeError(mockStatus.PLAY_SERVICES_NOT_AVAILABLE),
    );
    await expect(google.signInWithGoogle()).rejects.toMatchObject({
      name: 'GoogleSignInError',
      kind: 'playServices',
    });
    mockNative.signIn.mockRejectedValueOnce(nativeError('10'));
    await expect(google.signInWithGoogle()).rejects.toMatchObject({ kind: 'failed', code: '10' });
    expect(console.warn).toHaveBeenCalledWith('Google sign-in failed (10)');
  });

  it('a success without an ID token is a failure', async () => {
    mockNative.signIn.mockResolvedValue({ type: 'success', data: { idToken: null, user: {} } });
    await expect(load().signInWithGoogle()).rejects.toMatchObject({
      kind: 'failed',
      code: 'NO_ID_TOKEN',
    });
  });
});

describe('signOutOfGoogle / revokeGoogleAccess', () => {
  it('call the library and swallow its failures', async () => {
    const google = load();
    mockNative.signOut.mockRejectedValueOnce(new Error('offline'));
    await expect(google.signOutOfGoogle()).resolves.toBeUndefined();
    mockNative.revokeAccess.mockRejectedValueOnce(new Error('offline'));
    await expect(google.revokeGoogleAccess()).resolves.toBeUndefined();
    expect(mockNative.signOut).toHaveBeenCalledTimes(1);
    expect(mockNative.revokeAccess).toHaveBeenCalledTimes(1);
  });
});
