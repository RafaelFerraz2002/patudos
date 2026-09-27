import { apiErrorSchema, validationIssueSchema } from '@patudos/shared';
import { z } from 'zod';

/**
 * Fragment that opens the "Vi este animal" form when the alert page loads
 * (`/a/<slug>#avistamento`; linked from the collar QR page). Lives here, not in the client
 * component, so server components can import the value.
 */
export const SIGHTING_FORM_ANCHOR = 'avistamento';

export type SubmitResult =
  | { kind: 'ok' }
  | { kind: 'rateLimited' }
  | { kind: 'invalid'; fields: string[] }
  | { kind: 'failed'; code?: string };

/**
 * Browser side of the anonymous forms: POSTs to this site's own route handler (never to the
 * API) and sorts the answer into what the form needs to show. 204 (honeypot) counts as ok.
 */
export async function submitPublicForm(url: string, body: unknown): Promise<SubmitResult> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { kind: 'failed', code: 'NETWORK_ERROR' };
  }
  if (res.ok) return { kind: 'ok' };
  if (res.status === 429) return { kind: 'rateLimited' };

  const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return { kind: 'failed' };
  if (parsed.data.code === 'VALIDATION_ERROR') {
    const details = z.array(validationIssueSchema).safeParse(parsed.data.details);
    const fields = details.success ? details.data.map((d) => d.field.split('.')[0]!) : [];
    return { kind: 'invalid', fields: [...new Set(fields)] };
  }
  return { kind: 'failed', code: parsed.data.code };
}

/** `datetime-local` value for "now" in the browser's zone (what the input expects). */
export function nowForDateTimeInput(date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
