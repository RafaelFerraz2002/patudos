import {
  LEGAL_VERSION,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
} from '@patudos/shared';
import { registerFormSchema } from './schemas';
import { validateForm } from './validation';

describe('validateForm', () => {
  it('returns normalised data for a valid login', () => {
    const result = validateForm(loginBodySchema, { email: 'Ana@Example.com', password: 'x' });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ email: 'ana@example.com', password: 'x' });
  });

  it('flags a bad email and an empty password on login', () => {
    const result = validateForm(loginBodySchema, { email: 'nope', password: '' });
    expect(result.data).toBeUndefined();
    expect(result.errors).toEqual({
      email: 'auth.validation.email',
      password: 'auth.validation.required',
    });
  });

  it('treats blank values as required, before any other rule', () => {
    const result = validateForm(registerBodySchema, {
      email: '',
      password: '',
      displayName: ' ',
      termsVersion: LEGAL_VERSION,
    });
    expect(result.errors).toEqual({
      email: 'auth.validation.required',
      password: 'auth.validation.required',
      displayName: 'auth.validation.required',
    });
  });

  it('maps the shared short message keys (min8) and generic size issues', () => {
    const result = validateForm(registerBodySchema, {
      email: 'ana@example.com',
      password: 'short',
      displayName: 'A',
      termsVersion: LEGAL_VERSION,
    });
    expect(result.errors).toEqual({
      password: 'auth.validation.min8',
      displayName: 'auth.validation.tooShort',
    });
  });

  it('keeps only the first issue per field', () => {
    const result = validateForm(registerBodySchema, {
      email: 'ana@example.com',
      password: 'p'.repeat(200),
      displayName: 'Ana',
      termsVersion: LEGAL_VERSION,
    });
    expect(result.errors).toEqual({ password: 'auth.validation.tooLong' });
  });

  it('validates the 6-digit reset code', () => {
    const bad = validateForm(resetPasswordBodySchema, {
      email: 'ana@example.com',
      code: '12ab',
      newPassword: 'longenough',
    });
    expect(bad.errors).toEqual({ code: 'auth.validation.code' });

    const ok = validateForm(resetPasswordBodySchema, {
      email: 'ana@example.com',
      code: '123456',
      newPassword: 'longenough',
    });
    expect(ok.data?.code).toBe('123456');
  });

  it('reports a password confirmation mismatch on the confirm field', () => {
    const result = validateForm(registerFormSchema, {
      email: 'ana@example.com',
      password: 'longenough',
      confirmPassword: 'different',
      displayName: 'Ana',
    });
    expect(result.errors).toEqual({ confirmPassword: 'auth.validation.passwordMismatch' });
  });

  it('adds the current terms version to the register body', () => {
    const result = validateForm(registerFormSchema, {
      email: 'ana@example.com',
      password: 'longenough',
      confirmPassword: 'longenough',
      displayName: 'Ana',
    });
    expect(result.data?.termsVersion).toBe(LEGAL_VERSION);
  });
});
