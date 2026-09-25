import {
  type Breed,
  breedSchema,
  type CreateAnimalBody,
  ownerAnimalSchema,
  type Species,
  type UpdateAnimalBody,
} from '@patudos/shared';
import { z } from 'zod';
import { authedFetch } from './authed-fetch';
import { apiFetch } from './client';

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
  get: (id: string) => authedFetch(`/v1/animals/${id}`, { schema: animalSchema }),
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
};
