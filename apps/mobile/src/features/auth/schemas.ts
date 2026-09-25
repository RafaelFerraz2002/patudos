import { registerBodySchema } from '@patudos/shared';
import { z } from 'zod';

/** Register form: the API body plus a client-only confirmation field. */
export const registerFormSchema = registerBodySchema
  .extend({ confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'passwordMismatch',
    path: ['confirmPassword'],
  });
export type RegisterFormValues = z.input<typeof registerFormSchema>;
