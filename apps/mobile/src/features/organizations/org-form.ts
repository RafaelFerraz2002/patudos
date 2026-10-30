import {
  type LatLng,
  type OrganizationInput,
  organizationInputSchema,
  type OrganizationKind,
  type OwnOrganization,
} from '@patudos/shared';
import { getErrorCode } from '@/features/auth/error-message';
import { type FieldErrors, validateForm } from '@/features/auth/validation';
import { ApiClientError } from '@/api/client';

/** Raw form state: text fields as typed, `kind`/`location` unset until chosen. */
export interface OrgFormValues {
  kind: OrganizationKind | null;
  name: string;
  description: string;
  addressText: string;
  location: LatLng | null;
  phone: string;
  website: string;
  contactEmail: string;
  openingHours: string;
  nif: string;
}

export type OrgField = keyof OrgFormValues | 'logoPhotoId';

export function emptyOrgForm(): OrgFormValues {
  return {
    kind: null,
    name: '',
    description: '',
    addressText: '',
    location: null,
    phone: '',
    website: '',
    contactEmail: '',
    openingHours: '',
    nif: '',
  };
}

export function orgFormFromOwn(org: OwnOrganization): OrgFormValues {
  return {
    kind: org.kind,
    name: org.name,
    description: org.description ?? '',
    addressText: org.addressText,
    location: org.location,
    phone: org.phone,
    website: org.website ?? '',
    contactEmail: org.contactEmail ?? '',
    openingHours: org.openingHours ?? '',
    nif: org.nif ?? '',
  };
}

/** Empty optional text → null (clears it on an edit). */
const orNull = (value: string) => (value.trim() === '' ? null : value);

/** Field → i18n key of the message for the shared schema's custom refinements. */
const CUSTOM_MESSAGES: Partial<Record<OrgField, string>> = {
  website: 'org.form.invalidWebsite',
  nif: 'org.form.invalidNif',
};

export type OrgValidation =
  { ok: true; body: OrganizationInput } | { ok: false; errors: FieldErrors };

/**
 * Validates with the shared `organizationInputSchema` (the same rules as the API). The full
 * body goes on edits too: the API only sends a VERIFIED organization back to review when the
 * name, type or NIF really changed.
 */
export function validateOrgForm(values: OrgFormValues, logoPhotoId: string | null): OrgValidation {
  const raw = {
    kind: values.kind ?? undefined,
    name: values.name,
    description: orNull(values.description),
    addressText: values.addressText,
    location: values.location ?? undefined,
    phone: values.phone.trim(),
    website: orNull(values.website.trim()),
    contactEmail: orNull(values.contactEmail.trim()),
    openingHours: orNull(values.openingHours),
    logoPhotoId,
    nif: orNull(values.nif.replace(/\s+/g, '')),
  };
  const result = validateForm(organizationInputSchema, raw);
  if (!result.errors) return { ok: true, body: result.data };
  const errors: FieldErrors = {};
  for (const [field, key] of Object.entries(result.errors)) {
    const top = field.split('.')[0] as OrgField;
    if (errors[top]) continue;
    const custom = CUSTOM_MESSAGES[top];
    errors[top] = custom && key === 'auth.validation.invalid' ? custom : key;
  }
  return { ok: false, errors };
}

/**
 * Whether the edit changes what the review checked (name, type or NIF, decision O4): on a
 * VERIFIED organization that sends it back to review. Compared as the API normalises them.
 */
export function changesReviewedFields(org: OwnOrganization, values: OrgFormValues): boolean {
  const nif = values.nif.replace(/\s+/g, '');
  return (
    values.name.trim() !== org.name ||
    values.kind !== org.kind ||
    (nif === '' ? null : nif) !== (org.nif ?? null)
  );
}

/**
 * API error → field errors (422 details) and the i18n key of the form-level message:
 * `errors.<CODE>` (the caller passes `org.form.saveError` as the default for unknown codes).
 */
export function describeOrgError(err: unknown): { fields: FieldErrors; messageKey: string } {
  const code = getErrorCode(err);
  const fields: FieldErrors = {};
  if (err instanceof ApiClientError && code === 'VALIDATION_ERROR') {
    const details = Array.isArray(err.details) ? err.details : [];
    for (const detail of details as { field?: unknown }[]) {
      if (typeof detail.field !== 'string') continue;
      const top = detail.field.split('.')[0] as OrgField;
      fields[top] = CUSTOM_MESSAGES[top] ?? 'auth.validation.invalid';
    }
  }
  return { fields, messageKey: code ? `errors.${code}` : 'org.form.saveError' };
}
