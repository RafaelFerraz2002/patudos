import { describe, expect, it } from 'vitest';
import { displayNameFromGoogle, isGoogleEmailAuthoritative } from './google.js';

describe('isGoogleEmailAuthoritative', () => {
  const claims = (email: string, emailVerified: boolean, hostedDomain: string | null = null) => ({
    email,
    emailVerified,
    hostedDomain,
  });

  it('trusts a verified Gmail address', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@gmail.com', true))).toBe(true);
  });

  it('trusts a verified googlemail.com address', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@googlemail.com', true))).toBe(true);
  });

  it('never trusts an unverified Gmail address', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@gmail.com', false))).toBe(false);
  });

  it('trusts a verified Google Workspace address (hd)', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@empresa.pt', true, 'empresa.pt'))).toBe(true);
  });

  it('does not trust a Workspace address that is not verified', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@empresa.pt', false, 'empresa.pt'))).toBe(false);
  });

  it('does not trust a verified address of another domain without hd', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@empresa.pt', true))).toBe(false);
    expect(isGoogleEmailAuthoritative(claims('ana@empresa.pt', true, ''))).toBe(false);
  });

  it('ignores case in the domain', () => {
    expect(isGoogleEmailAuthoritative(claims('Ana@GMail.COM', true))).toBe(true);
  });

  it('does not treat a lookalike domain as Gmail', () => {
    expect(isGoogleEmailAuthoritative(claims('ana@notgmail.com', true))).toBe(false);
    expect(isGoogleEmailAuthoritative(claims('ana@gmail.com.evil.pt', true))).toBe(false);
  });
});

describe('displayNameFromGoogle', () => {
  it('keeps a normal name', () => {
    expect(displayNameFromGoogle('Ana Silva', 'ana@gmail.com')).toBe('Ana Silva');
  });

  it('collapses and trims whitespace', () => {
    expect(displayNameFromGoogle('  Ana \n  Maria\tSilva ', 'ana@gmail.com')).toBe(
      'Ana Maria Silva',
    );
  });

  it('cuts a long name to 60 characters', () => {
    const name = 'A'.repeat(71);
    expect(displayNameFromGoogle(name, 'ana@gmail.com')).toBe('A'.repeat(60));
  });

  it('never splits an emoji at the cut', () => {
    const name = `${'a'.repeat(59)}🐶🐶`;
    const result = displayNameFromGoogle(name, 'ana@gmail.com');
    expect(result).toBe(`${'a'.repeat(59)}🐶`);
    expect(Array.from(result)).toHaveLength(60);
  });

  it('does not end in a space after the cut', () => {
    const name = `${'a'.repeat(59)} bcd`;
    expect(displayNameFromGoogle(name, 'ana@gmail.com')).toBe('a'.repeat(59));
  });

  it('falls back to the local part of the email', () => {
    expect(displayNameFromGoogle(null, 'rui.costa@gmail.com')).toBe('rui.costa');
    expect(displayNameFromGoogle(' ', 'rui.costa@gmail.com')).toBe('rui.costa');
    expect(displayNameFromGoogle('R', 'rui.costa@gmail.com')).toBe('rui.costa');
  });

  it('drops the +tag of the local part', () => {
    expect(displayNameFromGoogle(null, 'ana.silva+pets@gmail.com')).toBe('ana.silva');
  });

  it('falls back to "Patudo" when nothing usable is left', () => {
    expect(displayNameFromGoogle(null, 'a+tag@x.pt')).toBe('Patudo');
    expect(displayNameFromGoogle('', 'a@x.pt')).toBe('Patudo');
  });

  it('cuts a long local part to 60 characters', () => {
    expect(displayNameFromGoogle(null, `${'b'.repeat(70)}@x.pt`)).toBe('b'.repeat(60));
  });
});
