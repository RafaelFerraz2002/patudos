import { randomBytes, randomInt } from 'node:crypto';

const SLUG_MAX = 30;
const SLUG_SUFFIX_LENGTH = 6;
const BASE36 = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** Base32-like alphabet: no digits that look like letters, easy to read off a collar tag. */
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
export const QR_TOKEN_LENGTH = 20;

/** "Bolinhas Açores" → "bolinhas-acores"; empty/unslugifiable names fall back to "animal". */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '');
  return slug || 'animal';
}

export function randomBase36(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += BASE36[randomInt(BASE36.length)];
  return out;
}

/** Public URL slug: slugified name + "-" + 6 random base36 chars. */
export function makePublicSlug(name: string): string {
  return `${slugify(name)}-${randomBase36(SLUG_SUFFIX_LENGTH)}`;
}

/** Collar QR token: 20 random chars from a 32-symbol alphabet (100 bits). */
export function makeQrToken(): string {
  const bytes = randomBytes(QR_TOKEN_LENGTH);
  let out = '';
  for (const b of bytes) out += BASE32[b & 31];
  return out;
}
