import { describe, expect, it } from 'vitest';
import { en, ptPT } from './index.js';

function keysOf(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : keysOf(v as Record<string, unknown>, `${prefix}${k}.`),
  );
}

describe('i18n dictionaries', () => {
  it('en has exactly the same keys as pt-PT', () => {
    expect(keysOf(en).sort()).toEqual(keysOf(ptPT).sort());
  });

  it('has no empty strings', () => {
    for (const dict of [ptPT, en]) {
      for (const key of keysOf(dict)) {
        const value = key
          .split('.')
          .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], dict);
        expect(value, key).not.toBe('');
      }
    }
  });
});
