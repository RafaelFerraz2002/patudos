import {
  type Breed,
  breedSchema,
  type CreateAnimalBody,
  followerPageSchema,
  ownerAnimalSchema,
  postPageSchema,
  type Species,
  type UpdateAnimalBody,
} from '@patudos/shared';
import { z } from 'zod';
import { useSession } from '@/auth/session-store';
import { authedFetch } from './authed-fetch';
import { apiFetch, type ApiRequestOptions } from './client';

/**
 * Public endpoints work anonymously but return per-viewer fields (e.g. `followedByMe`) when a
 * token is sent, so we attach one whenever there is a session.
 */
function publicFetch<T>(path: string, options: ApiRequestOptions<T>): Promise<T> {
  return useSession.getState().tokens ? authedFetch(path, options) : apiFetch(path, options);
}

function withCursor(path: string, cursor?: string): string {
  return cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
}

/**
 * GET /v1/animals/:id returns the owner DTO to the owner and the public DTO to everyone else.
 * One schema covers both: the private fields are simply absent for non-owners.
 */
export const animalSchema = ownerAnimalSchema.partial({ microchip: true, qrToken: true });
export type Animal = z.infer<typeof animalSchema>;

const animalListSchema = z.array(ownerAnimalSchema);
const breedListSchema = z.array(breedSchema);

export const animalsApi = {
  listMine: () => authedFetch('/v1/me/animals', { schema: animalListSchema }),
  get: (id: string) => publicFetch(`/v1/animals/${id}`, { schema: animalSchema }),
  create: (body: CreateAnimalBody) =>
    authedFetch('/v1/animals', { method: 'POST', body, schema: ownerAnimalSchema }),
  update: (id: string, body: UpdateAnimalBody) =>
    authedFetch(`/v1/animals/${id}`, { method: 'PATCH', body, schema: ownerAnimalSchema }),
  setPhotos: (id: string, photoIds: string[]) =>
    authedFetch(`/v1/animals/${id}/photos`, {
      method: 'PUT',
      body: { photoIds },
      schema: ownerAnimalSchema,
    }),
  remove: (id: string) => authedFetch(`/v1/animals/${id}`, { method: 'DELETE' }),
  /** Public endpoint (no token needed). */
  breeds: (species: Species): Promise<Breed[]> =>
    apiFetch(`/v1/breeds?species=${encodeURIComponent(species)}`, { schema: breedListSchema }),
  follow: (id: string) => authedFetch(`/v1/animals/${id}/follow`, { method: 'POST' }),
  unfollow: (id: string) => authedFetch(`/v1/animals/${id}/follow`, { method: 'DELETE' }),
  /** Public; newest follower first. */
  followers: (id: string, cursor?: string) =>
    publicFetch(withCursor(`/v1/animals/${id}/followers`, cursor), { schema: followerPageSchema }),
  /** Public; the animal's posts, newest first (FOLLOWERS-only posts need a token). */
  posts: (id: string, cursor?: string) =>
    publicFetch(withCursor(`/v1/animals/${id}/posts`, cursor), { schema: postPageSchema }),
};
