import { detectLocale } from './index';

describe('detectLocale', () => {
  it.each([
    ['pt-PT', 'pt-PT'],
    ['pt-BR', 'pt-PT'],
    ['en-GB', 'en'],
    ['en', 'en'],
    ['fr-FR', 'pt-PT'],
    [undefined, 'pt-PT'],
  ])('%s → %s', (input, expected) => {
    expect(detectLocale(input)).toBe(expected);
  });
});
