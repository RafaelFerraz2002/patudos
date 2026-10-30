import { type Post } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { authedFetch } from '@/api/authed-fetch';
import { type PostPage } from '@/api/posts';
import { useSession } from '@/auth/session-store';
import { feedKeys, postKeys } from './keys';
import {
  flattenPosts,
  type PostFeedData,
  useDeletePost,
  useFollowingFeed,
  useNearbyFeed,
  useToggleLike,
} from './queries';

jest.mock('@/api/authed-fetch', () => ({ authedFetch: jest.fn() }));
jest.mock('@/api/client', () => ({ apiFetch: jest.fn(), ApiClientError: class extends Error {} }));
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

const variant = { url: 'https://cdn.test/p.webp', width: 320, height: 240 };
const author = {
  id: 'a1a1a1a1-0000-4000-8000-000000000001',
  displayName: 'Rita',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};
function post(id: string, overrides: Partial<Post> = {}): Post {
  return {
    id,
    type: 'REGULAR',
    caption: '',
    visibility: 'PUBLIC',
    author,
    animals: [],
    photos: [{ id: `${id}-photo`, thumb: variant, medium: variant, large: variant }],
    likesCount: 1,
    commentsCount: 0,
    likedByMe: false,
    createdAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}
const page1: PostPage = { items: [post('p1'), post('p2')], nextCursor: 'cursor-1' };
const page2: PostPage = { items: [post('p3')], nextCursor: null };

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  authedFetchMock.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: null,
  });
});

describe('useFollowingFeed', () => {
  it('loads pages with the cursor and merges them', async () => {
    authedFetchMock.mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);
    const { result } = await renderHook(() => useFollowingFeed(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/feed/following', expect.anything());
    expect(flattenPosts(result.current.data).map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(authedFetchMock).toHaveBeenLastCalledWith(
      '/v1/feed/following?cursor=cursor-1',
      expect.anything(),
    );
    await waitFor(() =>
      expect(flattenPosts(result.current.data).map((p) => p.id)).toEqual(['p1', 'p2', 'p3']),
    );
    expect(result.current.hasNextPage).toBe(false);
  });

  it('stays idle while signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null });
    const { result } = await renderHook(() => useFollowingFeed(), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(authedFetchMock).not.toHaveBeenCalled();
  });
});

describe('useNearbyFeed', () => {
  it('is idle without a position and queries with rounded coordinates once known', async () => {
    authedFetchMock.mockResolvedValue(page2);
    const { result, rerender } = await renderHook(
      (params: { lat: number; lng: number; radiusKm: number } | null) => useNearbyFeed(params),
      { wrapper, initialProps: null },
    );
    expect(result.current.fetchStatus).toBe('idle');

    await rerender({ lat: 41.149612, lng: -8.610987, radiusKm: 10 });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(authedFetchMock).toHaveBeenCalledWith(
      '/v1/feed/nearby?lat=41.1496&lng=-8.611&radiusKm=10',
      expect.anything(),
    );
  });
});

describe('useToggleLike', () => {
  const seed = () => {
    const data: PostFeedData = { pages: [page1, page2], pageParams: [undefined, 'cursor-1'] };
    client.setQueryData(feedKeys.following(), data);
    client.setQueryData(feedKeys.animal('an1'), {
      pages: [{ items: [post('p3')], nextCursor: null }],
      pageParams: [undefined],
    } satisfies PostFeedData);
    client.setQueryData(postKeys.detail('p3'), post('p3'));
  };
  const likeState = () => {
    const following = client.getQueryData<PostFeedData>(feedKeys.following());
    const animal = client.getQueryData<PostFeedData>(feedKeys.animal('an1'));
    const detail = client.getQueryData<Post>(postKeys.detail('p3'));
    return {
      following: following?.pages[1]?.items[0],
      animal: animal?.pages[0]?.items[0],
      detail,
    };
  };

  it('optimistically updates every cached page and the detail, then calls the API', async () => {
    seed();
    let resolve: () => void = () => {};
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    authedFetchMock.mockImplementation(() => pending as Promise<never>);
    const { result } = await renderHook(() => useToggleLike('p3'), { wrapper });
    await act(async () => {
      result.current.mutate(true);
    });

    await waitFor(() => expect(likeState().detail?.likedByMe).toBe(true));
    const optimistic = likeState();
    expect(optimistic.following).toMatchObject({ likedByMe: true, likesCount: 2 });
    expect(optimistic.animal).toMatchObject({ likedByMe: true, likesCount: 2 });
    expect(optimistic.detail).toMatchObject({ likedByMe: true, likesCount: 2 });
    // Untouched page keeps its identity.
    expect(client.getQueryData<PostFeedData>(feedKeys.following())?.pages[0]).toBe(page1);

    await act(async () => {
      resolve();
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/posts/p3/like', { method: 'POST' });
    expect(likeState().detail).toMatchObject({ likedByMe: true, likesCount: 2 });
  });

  it('rolls every cache back when the request fails', async () => {
    seed();
    authedFetchMock.mockRejectedValue(new Error('boom'));
    const { result } = await renderHook(() => useToggleLike('p3'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(true).catch(() => {});
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const rolledBack = likeState();
    expect(rolledBack.following).toMatchObject({ likedByMe: false, likesCount: 1 });
    expect(rolledBack.animal).toMatchObject({ likedByMe: false, likesCount: 1 });
    expect(rolledBack.detail).toMatchObject({ likedByMe: false, likesCount: 1 });
  });

  it('unlike sends DELETE and never goes negative', async () => {
    client.setQueryData(postKeys.detail('p9'), post('p9', { likedByMe: true, likesCount: 0 }));
    authedFetchMock.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useToggleLike('p9'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(false);
    });
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/posts/p9/like', { method: 'DELETE' });
    expect(client.getQueryData<Post>(postKeys.detail('p9'))).toMatchObject({
      likedByMe: false,
      likesCount: 0,
    });
  });
});

describe('useDeletePost', () => {
  it('removes the post from every list and drops its detail', async () => {
    client.setQueryData(feedKeys.following(), {
      pages: [page1, page2],
      pageParams: [undefined, 'cursor-1'],
    } satisfies PostFeedData);
    client.setQueryData(postKeys.detail('p2'), post('p2'));
    authedFetchMock.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeletePost(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('p2');
    });
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/posts/p2', { method: 'DELETE' });
    const following = client.getQueryData<PostFeedData>(feedKeys.following());
    expect(flattenPosts(following).map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(client.getQueryData(postKeys.detail('p2'))).toBeUndefined();
  });
});
