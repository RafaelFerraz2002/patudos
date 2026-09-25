import {
  makePublicSlug,
  makeQrToken,
  QR_TOKEN_LENGTH,
  randomBase36,
  slugify,
} from './animal-ids.js';

describe('slugify', () => {
  it('strips diacritics, lowercases and collapses separators', () => {
    expect(slugify('Bolinhas Açores')).toBe('bolinhas-acores');
    expect(slugify('  Sr. João!!  ')).toBe('sr-joao');
    expect(slugify('Kiko--&--Nina')).toBe('kiko-nina');
  });

  it('caps the length at 30 without a trailing dash', () => {
    const slug = slugify('a'.repeat(29) + ' ' + 'b'.repeat(10));
    expect(slug).toBe('a'.repeat(29));
    expect(slugify('x'.repeat(50))).toHaveLength(30);
  });

  it('falls back to "animal" when nothing survives', () => {
    expect(slugify('')).toBe('animal');
    expect(slugify('日本')).toBe('animal');
    expect(slugify('---')).toBe('animal');
  });
});

describe('makePublicSlug', () => {
  it('appends 6 base36 chars and is unique per call', () => {
    const a = makePublicSlug('Rex');
    const b = makePublicSlug('Rex');
    expect(a).toMatch(/^rex-[a-z0-9]{6}$/);
    expect(a).not.toBe(b);
  });

  it('randomBase36 only uses the base36 alphabet', () => {
    expect(randomBase36(200)).toMatch(/^[a-z0-9]{200}$/);
  });
});

describe('makeQrToken', () => {
  it('is 20 chars from the base32-like alphabet', () => {
    for (let i = 0; i < 50; i++) {
      const token = makeQrToken();
      expect(token).toHaveLength(QR_TOKEN_LENGTH);
      expect(token).toMatch(/^[a-z2-7]+$/);
    }
    expect(makeQrToken()).not.toBe(makeQrToken());
  });
});
