import { isBot } from './honeypot.js';

describe('isBot', () => {
  it('flags a filled honeypot', () => {
    expect(isBot('https://spam.example')).toBe(true);
  });

  it('lets an empty, blank or missing honeypot through', () => {
    expect(isBot(undefined)).toBe(false);
    expect(isBot(null)).toBe(false);
    expect(isBot('')).toBe(false);
    expect(isBot('   ')).toBe(false);
  });
});
