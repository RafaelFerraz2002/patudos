import { LEGAL_VERSION, registerBodySchema } from '@patudos/shared';
import { z } from 'zod';

/**
 * Register form: the API body plus a client-only confirmation field. `termsVersion` is not a
 * form field: it is the version of the texts this build links to (decision 186).
 */
export const registerFormSchema = registerBodySchema
  .extend({
    confirmPassword: z.string(),
    termsVersion: registerBodySchema.shape.termsVersion.default(LEGAL_VERSION),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'passwordMismatch',
    path: ['confirmPassword'],
  });
export type RegisterFormValues = z.input<typeof registerFormSchema>;
