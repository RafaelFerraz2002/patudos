import { z } from 'zod';
import { COLORS, SEX, SIZE, SPECIES } from '../enums.js';
import { photoSchema } from './media.js';
import { publicUserSchema } from './users.js';

export const ANIMAL_MAX_PHOTOS = 10;
export const BIRTH_PRECISION = ['DAY', 'MONTH', 'YEAR'] as const;

export const breedSchema = z.object({
  id: z.number().int(),
  species: z.enum(SPECIES),
  namePt: z.string(),
  nameEn: z.string(),
});
export type Breed = z.infer<typeof breedSchema>;

const animalBaseBody = z.object({
  name: z.string().trim().min(1).max(40),
  species: z.enum(SPECIES),
  breedId: z.number().int().positive().nullable(),
  sex: z.enum(SEX),
  /** ISO date (YYYY-MM-DD); precision says how much of it is meaningful. */
  birthDate: z.iso.date().nullable(),
  birthPrecision: z.enum(BIRTH_PRECISION).nullable(),
  size: z.enum(SIZE),
  colors: z.array(z.enum(COLORS)).min(1).max(4),
  distinctiveMarks: z.string().trim().max(500).nullable(),
  neutered: z.boolean().nullable(),
  microchip: z
    .string()
    .trim()
    .regex(/^\d{15}$/, 'microchip')
    .nullable(),
  photoIds: z.array(z.uuid()).max(ANIMAL_MAX_PHOTOS),
});

export const createAnimalBodySchema = animalBaseBody.partial({
  breedId: true,
  birthDate: true,
  birthPrecision: true,
  distinctiveMarks: true,
  neutered: true,
  microchip: true,
  photoIds: true,
});
export type CreateAnimalBody = z.infer<typeof createAnimalBodySchema>;

export const updateAnimalBodySchema = animalBaseBody.partial();
export type UpdateAnimalBody = z.infer<typeof updateAnimalBodySchema>;

export const setAnimalPhotosBodySchema = z.object({
  photoIds: z.array(z.uuid()).max(ANIMAL_MAX_PHOTOS),
});

/**
 * The animal's ACTIVE lost alert, as anyone may see it on the profile (the "Desaparecido desde"
 * badge and the link to the alert). Never the last-seen point: that lives on the alert itself.
 */
export const animalActiveAlertSchema = z.object({
  id: z.uuid(),
  publicSlug: z.string(),
  lastSeenAt: z.iso.datetime(),
});
export type AnimalActiveAlert = z.infer<typeof animalActiveAlertSchema>;

/** What anyone can see about an animal. */
export const publicAnimalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  species: z.enum(SPECIES),
  breed: breedSchema.nullable(),
  sex: z.enum(SEX),
  birthDate: z.iso.date().nullable(),
  birthPrecision: z.enum(BIRTH_PRECISION).nullable(),
  size: z.enum(SIZE),
  colors: z.array(z.enum(COLORS)),
  distinctiveMarks: z.string().nullable(),
  neutered: z.boolean().nullable(),
  publicSlug: z.string(),
  photos: z.array(photoSchema),
  owner: publicUserSchema,
  followersCount: z.number().int(),
  postsCount: z.number().int(),
  /** False for anonymous callers and for the owner. */
  followedByMe: z.boolean(),
  /** Null unless the animal is lost right now (an ACTIVE alert). */
  activeAlert: animalActiveAlertSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type PublicAnimal = z.infer<typeof publicAnimalSchema>;

/** Owner view: adds the private fields. */
export const ownerAnimalSchema = publicAnimalSchema.extend({
  microchip: z.string().nullable(),
  /** Collar QR token (`/q/:token`); owner-only, never in any public body. Regenerable. */
  qrToken: z.string(),
});
export type OwnerAnimal = z.infer<typeof ownerAnimalSchema>;

export const ANIMAL_ERROR_CODES = {
  ANIMAL_NOT_FOUND: 'ANIMAL_NOT_FOUND',
  BREED_NOT_FOUND: 'BREED_NOT_FOUND',
  BREED_SPECIES_MISMATCH: 'BREED_SPECIES_MISMATCH',
  TOO_MANY_PHOTOS: 'TOO_MANY_PHOTOS',
  /** DELETE /animals/:id while it has an ACTIVE alert (details: `{ alertId }`). */
  ANIMAL_HAS_ACTIVE_ALERT: 'ANIMAL_HAS_ACTIVE_ALERT',
} as const;
