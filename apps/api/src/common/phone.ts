/** `phoneSchema`'s pattern (validated with the spaces; `normalizePhone` strips them). */
export const PHONE_PATTERN = /^\+?[0-9 ]{9,20}$/;

/**
 * Stored form of a validated phone, like `phoneSchema`'s transform. Not a class-transformer
 * Transform: that would run before validation and change what the pattern counts.
 */
export function normalizePhone(phone: string): string {
  return phone.replace(/\s+/g, '');
}
