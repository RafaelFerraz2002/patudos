import { z } from 'zod';
import { ORGANIZATION_KINDS } from '../enums.js';

/**
 * Enough about a public (verified) organization to show the "Verificado" badge and the
 * "Está em <organização>" card and to link to its page. Lives apart from organizations.ts so
 * users.ts and found-reports.ts can import it without an import cycle.
 */
export const orgRefSchema = z.object({
  publicSlug: z.string(),
  kind: z.enum(ORGANIZATION_KINDS),
  name: z.string(),
});
export type OrgRef = z.infer<typeof orgRefSchema>;
