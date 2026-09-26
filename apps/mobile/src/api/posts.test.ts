import { useSession } from '@/auth/session-store';
import { authedFetch } from './authed-fetch';
import { apiFetch } from './client';
import { fetchMaybeAuthed, postsApi } from './posts';

jest.mock('./authed-fetch', () => ({ authedFetch: jest.fn() }));
jest.mock('./client', () => ({ apiFetch: jest.fn(), ApiClientError: class extends Error {} }));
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

const signedIn = () =>
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
  });
const signedOut = () => useSession.setState({ status: 'signedOut', tokens: null });

beforeEach(() => {
  authedFetchMock.mockReset();
  apiFetchMock.mockReset();
  authedFetchMock.mockResolvedValue(undefined);
  apiFetchMock.mockResolvedValue(undefined);
});

describe('fetchMaybeAuthed', () => {
  it('attaches the token when signed in and goes anonymous otherwise', async () => {
    signedIn();
    await fetchMaybeAuthed('/v1/x');
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/x', {});
    expect(apiFetchMock).not.toHaveBeenCalled();

    signedOut();
    await fetchMaybeAuthed('/v1/x');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/x', {});
  });
});

describe('postsApi paths', () => {
  it('builds public reads with optional cursors', async () => {
    signedOut();
    await postsApi.get('p1');
    await postsApi.comments('p1');
    await postsApi.comments('p1', 'c/1');
    await postsApi.animalPosts('a1', 'c2');
    await postsApi.feedNearby({ lat: 41.15, lng: -8.61, radiusKm: 5 });
    expect(apiFetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/v1/posts/p1',
      '/v1/posts/p1/comments',
      '/v1/posts/p1/comments?cursor=c%2F1',
      '/v1/animals/a1/posts?cursor=c2',
      '/v1/feed/nearby?lat=41.15&lng=-8.61&radiusKm=5',
    ]);
    expect(authedFetchMock).not.toHaveBeenCalled();
  });

  it('always authenticates writes and the following feed', async () => {
    signedOut();
    await postsApi.like('p1');
    await postsApi.unlike('p1');
    await postsApi.remove('p1');
    await postsApi.deleteComment('c1');
    await postsApi.addComment('p1', 'olá');
    await postsApi.feedFollowing('cur');
    await postsApi.create({ animalIds: ['a'], photoIds: ['p'], caption: 'x' });
    expect(authedFetchMock.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['/v1/posts/p1/like', 'POST'],
      ['/v1/posts/p1/like', 'DELETE'],
      ['/v1/posts/p1', 'DELETE'],
      ['/v1/comments/c1', 'DELETE'],
      ['/v1/posts/p1/comments', 'POST'],
      ['/v1/feed/following?cursor=cur', undefined],
      ['/v1/posts', 'POST'],
    ]);
    expect(authedFetchMock).toHaveBeenCalledWith(
      '/v1/posts/p1/comments',
      expect.objectContaining({ body: { body: 'olá' } }),
    );
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
});
