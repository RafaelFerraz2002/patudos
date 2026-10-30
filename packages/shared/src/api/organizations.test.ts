import { describe, expect, it } from 'vitest';
import {
  adminOrganizationActionSchema,
  isValidNif,
  organizationInputSchema,
  organizationPatchSchema,
} from './organizations.js';

const valid = {
  kind: 'SHELTER',
  name: '  Abrigo de Exemplo  ',
  addressText: 'Rua do Exemplo, 100, Porto',
  location: { lat: 41.15, lng: -8.61 },
  phone: '+351 200 000 001',
};

describe('isValidNif', () => {
  it('accepts 9 digits with a correct check digit', () => {
    expect(isValidNif('123456789')).toBe(true);
    // Remainder 0 or 1 → check digit 0.
    expect(isValidNif('500000000')).toBe(true);
  });

  it('refuses a wrong check digit, the wrong length and non-digits', () => {
    expect(isValidNif('123456788')).toBe(false);
    expect(isValidNif('12345678')).toBe(false);
    expect(isValidNif('1234567890')).toBe(false);
    expect(isValidNif('12345678a')).toBe(false);
    expect(isValidNif('')).toBe(false);
  });
});

describe('organizationInputSchema', () => {
  it('accepts a minimal request, trims the name and normalises the phone', () => {
    const out = organizationInputSchema.parse(valid);
    expect(out.name).toBe('Abrigo de Exemplo');
    expect(out.phone).toBe('+351200000001');
  });

  it('accepts http(s) websites only', () => {
    expect(
      organizationInputSchema.safeParse({ ...valid, website: 'https://example.org/a' }).success,
    ).toBe(true);
    expect(
      organizationInputSchema.safeParse({ ...valid, website: 'http://example.org' }).success,
    ).toBe(true);
    for (const website of [
      'javascript:alert(1)',
      'ftp://example.org',
      'example.org',
      'data:text/html,x',
    ]) {
      expect(organizationInputSchema.safeParse({ ...valid, website }).success, website).toBe(false);
    }
  });

  it('validates the NIF check digit and allows null to clear it', () => {
    expect(organizationInputSchema.safeParse({ ...valid, nif: '123456789' }).success).toBe(true);
    expect(organizationInputSchema.safeParse({ ...valid, nif: '123456788' }).success).toBe(false);
    expect(organizationPatchSchema.safeParse({ nif: null }).success).toBe(true);
  });

  it('refuses a 1-character name, an out-of-range latitude and a short address', () => {
    expect(organizationInputSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false);
    expect(
      organizationInputSchema.safeParse({ ...valid, location: { lat: 91, lng: 0 } }).success,
    ).toBe(false);
    expect(organizationInputSchema.safeParse({ ...valid, addressText: 'Rua' }).success).toBe(false);
  });

  it('patch is partial', () => {
    expect(organizationPatchSchema.safeParse({ phone: '912345678' }).success).toBe(true);
    expect(organizationPatchSchema.safeParse({}).success).toBe(true);
  });
});

describe('adminOrganizationActionSchema', () => {
  it('requires a 10–500 character reason to reject', () => {
    expect(adminOrganizationActionSchema.safeParse({ action: 'REJECT' }).success).toBe(false);
    expect(
      adminOrganizationActionSchema.safeParse({ action: 'REJECT', reason: 'curto' }).success,
    ).toBe(false);
    expect(
      adminOrganizationActionSchema.safeParse({
        action: 'REJECT',
        reason: 'Falta a morada completa.',
      }).success,
    ).toBe(true);
  });

  it('approving names the version the admin reviewed', () => {
    expect(adminOrganizationActionSchema.safeParse({ action: 'APPROVE' }).success).toBe(false);
    expect(
      adminOrganizationActionSchema.safeParse({
        action: 'APPROVE',
        expectedUpdatedAt: '2026-10-30T10:00:00.000Z',
      }).success,
    ).toBe(true);
  });
});
