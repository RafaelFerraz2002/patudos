import { type z, type ZodType } from 'zod';

/** Field name → i18n key of the message to show under it. `_form` is used for object-level issues. */
export type FieldErrors = Record<string, string>;

export type ValidationResult<T> =
  { data: T; errors?: undefined } | { data?: undefined; errors: FieldErrors };

/** Short message keys the shared zod schemas use (e.g. `min8`, `phone`, `code`). */
const SHORT_MESSAGE_KEYS = new Set(['min8', 'phone', 'code', 'passwordMismatch', 'required']);

/**
 * Runs a zod schema over raw form values and maps the first issue of each field to an i18n key
 * under `auth.validation.*`. Returns the parsed (trimmed/normalised) data on success.
 */
export function validateForm<S extends ZodType>(
  schema: S,
  values: unknown,
): ValidationResult<z.output<S>> {
  const result = schema.safeParse(values);
  if (result.success) return { data: result.data };

  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path.length ? issue.path.map(String).join('.') : '_form';
    if (errors[field]) continue;
    errors[field] = issueMessageKey(issue, getAtPath(values, issue.path));
  }
  return { errors };
}

export function issueMessageKey(issue: z.core.$ZodIssue, rawValue: unknown): string {
  if (isBlank(rawValue)) return 'auth.validation.required';
  if (SHORT_MESSAGE_KEYS.has(issue.message)) return `auth.validation.${issue.message}`;
  switch (issue.code) {
    case 'invalid_format':
      return issue.format === 'email' ? 'auth.validation.email' : 'auth.validation.invalid';
    case 'too_small':
      return 'auth.validation.tooShort';
    case 'too_big':
      return 'auth.validation.tooLong';
    default:
      return 'auth.validation.invalid';
  }
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim());
}

function getAtPath(values: unknown, path: readonly PropertyKey[]): unknown {
  return path.reduce<unknown>(
    (acc, key) =>
      acc && typeof acc === 'object' ? (acc as Record<PropertyKey, unknown>)[key] : undefined,
    values,
  );
}
