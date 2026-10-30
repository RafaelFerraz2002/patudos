import { z } from 'zod';
import { SPECIES } from '../enums.js';
import { cursorPageSchema, cursorQuerySchema } from './pagination.js';
import { photoSchema, photoVariantSchema } from './media.js';
import { publicUserSchema } from './users.js';

export const POST_MAX_PHOTOS = 10;
export const POST_MAX_ANIMALS = 5;
export const POST_CAPTION_MAX = 2000;
export const COMMENT_MAX = 1000;
export const POST_VISIBILITY = ['PUBLIC', 'FOLLOWERS'] as const;
export const POST_TYPE = ['REGULAR', 'REUNION'] as const;
export const NEARBY_RADIUS_KM = { min: 1, max: 50, default: 10 } as const;

export const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof latLngSchema>;

/** Enough about an animal to render a chip/avatar inside a post. */
export const animalSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  species: z.enum(SPECIES),
  publicSlug: z.string(),
  thumb: photoVariantSchema.nullable(),
});
export type AnimalSummary = z.infer<typeof animalSummarySchema>;

export const postSchema = z.object({
  id: z.uuid(),
  type: z.enum(POST_TYPE),
  caption: z.string(),
  visibility: z.enum(POST_VISIBILITY),
  author: publicUserSchema,
  animals: z.array(animalSummarySchema),
  photos: z.array(photoSchema),
  likesCount: z.number().int(),
  commentsCount: z.number().int(),
  /** False for anonymous callers. */
  likedByMe: z.boolean(),
  /** Only on the nearby feed; whole km, at least 1. */
  distanceKm: z.number().nullable().optional(),
  createdAt: z.iso.datetime(),
});
export type Post = z.infer<typeof postSchema>;

export const createPostBodySchema = z.object({
  caption: z.string().trim().max(POST_CAPTION_MAX).default(''),
  animalIds: z.array(z.uuid()).min(1).max(POST_MAX_ANIMALS),
  photoIds: z.array(z.uuid()).min(1).max(POST_MAX_PHOTOS),
  visibility: z.enum(POST_VISIBILITY).default('PUBLIC'),
  /** Where the post was made; stored only after a ~300 m random offset. */
  location: latLngSchema.nullable().optional(),
});
export type CreatePostBody = z.input<typeof createPostBodySchema>;

export const updatePostBodySchema = z.object({
  caption: z.string().trim().max(POST_CAPTION_MAX).optional(),
  visibility: z.enum(POST_VISIBILITY).optional(),
});

export const commentSchema = z.object({
  id: z.uuid(),
  postId: z.uuid(),
  author: publicUserSchema,
  body: z.string(),
  createdAt: z.iso.datetime(),
});
export type Comment = z.infer<typeof commentSchema>;

export const createCommentBodySchema = z.object({
  body: z.string().trim().min(1).max(COMMENT_MAX),
});

export const nearbyFeedQuerySchema = cursorQuerySchema.extend({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  /** Whole km only: a decimal radius would turn the radius filter into a distance oracle. */
  radiusKm: z.coerce
    .number()
    .int()
    .min(NEARBY_RADIUS_KM.min)
    .max(NEARBY_RADIUS_KM.max)
    .default(NEARBY_RADIUS_KM.default),
});

export const postPageSchema = cursorPageSchema(postSchema);
export const commentPageSchema = cursorPageSchema(commentSchema);
export const followerPageSchema = cursorPageSchema(publicUserSchema);

export const SOCIAL_ERROR_CODES = {
  POST_NOT_FOUND: 'POST_NOT_FOUND',
  COMMENT_NOT_FOUND: 'COMMENT_NOT_FOUND',
  ANIMAL_NOT_OWNED: 'ANIMAL_NOT_OWNED',
  CANNOT_FOLLOW_OWN_ANIMAL: 'CANNOT_FOLLOW_OWN_ANIMAL',
  USER_BLOCKED: 'USER_BLOCKED',
} as const;
