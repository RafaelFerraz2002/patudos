import {
  type Comment,
  commentPageSchema,
  commentSchema,
  type CreatePostBody,
  type CursorPage,
  type Post,
  postPageSchema,
  postSchema,
} from '@patudos/shared';
import { useSession } from '@/auth/session-store';
import { authedFetch } from './authed-fetch';
import { apiFetch, type ApiRequestOptions } from './client';

export type PostPage = CursorPage<Post>;
export type CommentPage = CursorPage<Comment>;

export interface NearbyFeedParams {
  lat: number;
  lng: number;
  radiusKm: number;
  cursor?: string;
}

export type UpdatePostBody = {
  caption?: string;
  visibility?: Post['visibility'];
};

/**
 * Public endpoints answer anonymous calls, but return `likedByMe` and followers-only content
 * when a token is attached — so send the token whenever there is a session.
 */
export function fetchMaybeAuthed<T = void>(
  path: string,
  options: ApiRequestOptions<T> = {},
): Promise<T> {
  return useSession.getState().tokens ? authedFetch(path, options) : apiFetch(path, options);
}

export function withQuery(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
): string {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return query ? `${path}?${query}` : path;
}

export const postsApi = {
  create: (body: CreatePostBody) =>
    authedFetch('/v1/posts', { method: 'POST', body, schema: postSchema }),
  get: (id: string) => fetchMaybeAuthed(`/v1/posts/${id}`, { schema: postSchema }),
  update: (id: string, body: UpdatePostBody) =>
    authedFetch(`/v1/posts/${id}`, { method: 'PATCH', body, schema: postSchema }),
  remove: (id: string) => authedFetch(`/v1/posts/${id}`, { method: 'DELETE' }),
  like: (id: string) => authedFetch(`/v1/posts/${id}/like`, { method: 'POST' }),
  unlike: (id: string) => authedFetch(`/v1/posts/${id}/like`, { method: 'DELETE' }),
  comments: (id: string, cursor?: string) =>
    fetchMaybeAuthed(withQuery(`/v1/posts/${id}/comments`, { cursor }), {
      schema: commentPageSchema,
    }),
  addComment: (id: string, body: string) =>
    authedFetch(`/v1/posts/${id}/comments`, {
      method: 'POST',
      body: { body },
      schema: commentSchema,
    }),
  deleteComment: (id: string) => authedFetch(`/v1/comments/${id}`, { method: 'DELETE' }),
  feedFollowing: (cursor?: string) =>
    authedFetch(withQuery('/v1/feed/following', { cursor }), { schema: postPageSchema }),
  feedNearby: ({ lat, lng, radiusKm, cursor }: NearbyFeedParams) =>
    fetchMaybeAuthed(withQuery('/v1/feed/nearby', { lat, lng, radiusKm, cursor }), {
      schema: postPageSchema,
    }),
  animalPosts: (animalId: string, cursor?: string) =>
    fetchMaybeAuthed(withQuery(`/v1/animals/${animalId}/posts`, { cursor }), {
      schema: postPageSchema,
    }),
};
