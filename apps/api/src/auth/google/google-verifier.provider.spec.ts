import { type ConfigService } from '@nestjs/config';
import type * as GoogleAuthLibrary from 'google-auth-library';
import { type Env } from '../../config/env.js';
import {
  createGoogleVerifier,
  GoogleAuthLibraryVerifier,
} from './google-id-token.verifier.js';

const constructed = vi.hoisted(() => vi.fn());

vi.mock('google-auth-library', async (importOriginal) => {
  const real = await importOriginal<typeof GoogleAuthLibrary>();
  class OAuth2Client extends real.OAuth2Client {
    constructor(...args: ConstructorParameters<typeof real.OAuth2Client>) {
      super(...args);
      constructed(...args);
    }
  }
  return { ...real, OAuth2Client };
});

const config = (ids: string[]) =>
  ({ get: () => ids }) as unknown as ConfigService<Env, true>;

describe('createGoogleVerifier', () => {
  beforeEach(() => constructed.mockClear());

  it('is null without client IDs and never builds a Google client', () => {
    expect(createGoogleVerifier(config([]))).toBeNull();
    expect(constructed).not.toHaveBeenCalled();
  });

  it('builds the google-auth-library verifier with client IDs', () => {
    const verifier = createGoogleVerifier(
      config(['1-abc.apps.googleusercontent.com']),
    );
    expect(verifier).toBeInstanceOf(GoogleAuthLibraryVerifier);
    expect(constructed).toHaveBeenCalledTimes(1);
  });
});
