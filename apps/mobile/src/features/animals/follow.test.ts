import { ApiClientError } from '@/api/client';
import { applyFollow, describeFollowError } from './follow';

describe('applyFollow', () => {
  const base = { followedByMe: false, followersCount: 3, name: 'Bolinhas' };

  it('follows: flips the flag and adds one follower', () => {
    expect(applyFollow(base, true)).toEqual({ ...base, followedByMe: true, followersCount: 4 });
  });

  it('unfollows: flips the flag and removes one follower', () => {
    expect(applyFollow({ ...base, followedByMe: true }, false)).toEqual({
      ...base,
      followedByMe: false,
      followersCount: 2,
    });
  });

  it('is a no-op when the state already matches (double taps)', () => {
    expect(applyFollow(base, false)).toBe(base);
    const following = { ...base, followedByMe: true };
    expect(applyFollow(following, true)).toBe(following);
  });

  it('never produces a negative count', () => {
    expect(applyFollow({ followedByMe: true, followersCount: 0 }, false).followersCount).toBe(0);
  });

  it('keeps every other field untouched', () => {
    expect(applyFollow(base, true).name).toBe('Bolinhas');
  });
});

describe('describeFollowError', () => {
  const err = (statusCode: number, code: string) =>
    new ApiClientError({ statusCode, code, message: code });

  it('asks to sign in on 401', () => {
    expect(describeFollowError(err(401, 'UNAUTHORIZED')).kind).toBe('signIn');
  });

  it('maps the social codes to their messages', () => {
    expect(describeFollowError(err(403, 'USER_BLOCKED'))).toEqual({
      kind: 'message',
      key: 'animals.follow.errors.USER_BLOCKED',
    });
    expect(describeFollowError(err(422, 'CANNOT_FOLLOW_OWN_ANIMAL')).key).toBe(
      'animals.follow.errors.CANNOT_FOLLOW_OWN_ANIMAL',
    );
  });

  it('falls back to a generic message', () => {
    expect(describeFollowError(err(500, 'INTERNAL_ERROR')).key).toBe(
      'animals.follow.errors.generic',
    );
    expect(describeFollowError(new Error('x')).key).toBe('animals.follow.errors.generic');
  });
});
