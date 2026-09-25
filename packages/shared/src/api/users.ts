import { z } from 'zod';
import { LOCALES } from '../enums.js';
import { photoSchema } from './media.js';
import { displayNameSchema, phoneSchema } from './auth.js';

/** What other users can see. */
export const publicUserSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  avatar: photoSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

/** What the user sees about themself. Never returned for other users. */
export const privateUserSchema = publicUserSchema.extend({
  email: z.string(),
  phone: z.string().nullable(),
  locale: z.enum(LOCALES),
  role: z.enum(['USER', 'ADMIN']),
});
export type PrivateUser = z.infer<typeof privateUserSchema>;

export const updateMeBodySchema = z.object({
  displayName: displayNameSchema.optional(),
  phone: phoneSchema.nullable().optional(),
  locale: z.enum(LOCALES).optional(),
  avatarPhotoId: z.uuid().nullable().optional(),
});
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

export const deleteMeBodySchema = z.object({ password: z.string().min(1) });
