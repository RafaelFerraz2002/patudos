import { z } from 'zod';
import { ACCOUNT_TYPES, LOCALES } from '../enums.js';
import { photoSchema } from './media.js';
import { orgRefSchema } from './org-ref.js';
import { AUTH_METHODS, displayNameSchema, phoneSchema } from './auth.js';

/** What other users can see. */
export const publicUserSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  /** The organization's logo for a public organization (else the account avatar). */
  avatar: photoSchema.nullable(),
  createdAt: z.iso.datetime(),
  /**
   * Set only for a public (verified, active) organization; `displayName` is then the
   * organization name. Null for everyone else, including organizations under review.
   */
  org: orgRefSchema.nullable(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

/** What the user sees about themself. Never returned for other users. */
export const privateUserSchema = publicUserSchema.extend({
  email: z.string(),
  phone: z.string().nullable(),
  locale: z.enum(LOCALES),
  role: z.enum(['USER', 'ADMIN']),
  accountType: z.enum(ACCOUNT_TYPES),
  /** Health booklet reminders (push + inbox); on by default. */
  healthReminders: z.boolean(),
  /** How this account signs in (decision 244): PASSWORD when it has one, GOOGLE when linked. */
  authMethods: z.array(z.enum(AUTH_METHODS)),
});
export type PrivateUser = z.infer<typeof privateUserSchema>;

export const updateMeBodySchema = z.object({
  displayName: displayNameSchema.optional(),
  phone: phoneSchema.nullable().optional(),
  locale: z.enum(LOCALES).optional(),
  avatarPhotoId: z.uuid().nullable().optional(),
  healthReminders: z.boolean().optional(),
});
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;
