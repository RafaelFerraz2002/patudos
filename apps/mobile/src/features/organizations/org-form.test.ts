import { ApiClientError } from '@/api/client';
import {
  changesReviewedFields,
  describeOrgError,
  emptyOrgForm,
  orgFormFromOwn,
  validateOrgForm,
} from './org-form';
import { ownOrg } from './test-fixtures';

const filled = () => ({
  ...emptyOrgForm(),
  kind: 'SHELTER' as const,
  name: '  Abrigo da Maria ',
  addressText: 'Rua das Flores, 10, Porto',
  location: { lat: 41.15, lng: -8.61 },
  phone: '912 345 678',
});

describe('validateOrgForm', () => {
  it('builds the API body: trimmed, empty optionals as null, logo id', () => {
    const result = validateOrgForm({ ...filled(), nif: '123 456 789' }, null);
    expect(result).toEqual({
      ok: true,
      body: expect.objectContaining({
        kind: 'SHELTER',
        name: 'Abrigo da Maria',
        description: null,
        website: null,
        contactEmail: null,
        openingHours: null,
        logoPhotoId: null,
        nif: '123456789',
        location: { lat: 41.15, lng: -8.61 },
      }),
    });
  });

  it('required fields, the type and the map pin', () => {
    const result = validateOrgForm(emptyOrgForm(), null);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toMatchObject({
      kind: 'auth.validation.required',
      name: 'auth.validation.required',
      addressText: 'auth.validation.required',
      location: 'auth.validation.required',
      phone: 'auth.validation.required',
    });
  });

  it('website only http(s), NIF with a valid check digit, email format', () => {
    const result = validateOrgForm(
      {
        ...filled(),
        website: 'javascript:alert(1)',
        nif: '123456780',
        contactEmail: 'not-an-email',
      },
      null,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toMatchObject({
      website: 'org.form.invalidWebsite',
      nif: 'org.form.invalidNif',
      contactEmail: 'auth.validation.email',
    });
  });
});

describe('changesReviewedFields', () => {
  const org = ownOrg({ verificationStatus: 'VERIFIED' });

  it('contact details and address do not send it back to review', () => {
    const values = {
      ...orgFormFromOwn(org),
      phone: '+351 222 000 111',
      addressText: 'Outra rua 1',
    };
    expect(changesReviewedFields(org, values)).toBe(false);
  });

  it('a new name, type or NIF does (the same name with spaces does not)', () => {
    const same = orgFormFromOwn(org);
    expect(changesReviewedFields(org, { ...same, name: ` ${org.name} ` })).toBe(false);
    expect(changesReviewedFields(org, { ...same, name: 'Outro nome' })).toBe(true);
    expect(changesReviewedFields(org, { ...same, kind: 'VET' })).toBe(true);
    expect(changesReviewedFields(org, { ...same, nif: '' })).toBe(true);
  });
});

describe('describeOrgError', () => {
  it('422 details become field errors; known codes their message', () => {
    const err = new ApiClientError({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'x',
      details: [
        { field: 'website', constraints: {} },
        { field: 'location.lat', constraints: {} },
      ],
    });
    expect(describeOrgError(err)).toEqual({
      fields: { website: 'org.form.invalidWebsite', location: 'auth.validation.invalid' },
      messageKey: 'errors.VALIDATION_ERROR',
    });
    expect(
      describeOrgError(
        new ApiClientError({ statusCode: 409, code: 'ORG_ALREADY_EXISTS', message: 'x' }),
      ).messageKey,
    ).toBe('errors.ORG_ALREADY_EXISTS');
    expect(describeOrgError(new Error('boom')).messageKey).toBe('org.form.saveError');
  });
});
