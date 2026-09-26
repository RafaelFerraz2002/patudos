import {
  EMPTY_CAPTION_EXCERPT,
  REPORT_EXCERPT_MAX,
  buildResolution,
  excerpt,
} from './report.helpers.js';

describe('report helpers', () => {
  describe('excerpt', () => {
    it('returns short text unchanged apart from whitespace normalisation', () => {
      expect(excerpt('  O Bolinhas\n\n a  brincar ')).toBe(
        'O Bolinhas a brincar',
      );
    });

    it('falls back for empty, blank or missing text', () => {
      expect(excerpt('')).toBe(EMPTY_CAPTION_EXCERPT);
      expect(excerpt('   \n ')).toBe(EMPTY_CAPTION_EXCERPT);
      expect(excerpt(null)).toBe(EMPTY_CAPTION_EXCERPT);
      expect(excerpt(undefined, 'n/a')).toBe('n/a');
    });

    it('truncates long text to the maximum length with an ellipsis', () => {
      const long = 'a'.repeat(REPORT_EXCERPT_MAX + 50);
      const out = excerpt(long);
      expect(Array.from(out)).toHaveLength(REPORT_EXCERPT_MAX);
      expect(out.endsWith('…')).toBe(true);
      expect(excerpt('b'.repeat(REPORT_EXCERPT_MAX))).toBe(
        'b'.repeat(REPORT_EXCERPT_MAX),
      );
    });

    it('counts code points, not UTF-16 units', () => {
      const emoji = '🐶'.repeat(REPORT_EXCERPT_MAX);
      expect(excerpt(emoji)).toBe(emoji);
    });
  });

  describe('buildResolution', () => {
    it('is just the action without a note', () => {
      expect(buildResolution('DISMISS', undefined)).toBe('DISMISS');
      expect(buildResolution('HIDE_CONTENT', '')).toBe('HIDE_CONTENT');
      expect(buildResolution('SUSPEND_USER', '   ')).toBe('SUSPEND_USER');
    });

    it('appends the trimmed note', () => {
      expect(buildResolution('HIDE_CONTENT', '  spam link ')).toBe(
        'HIDE_CONTENT: spam link',
      );
    });
  });
});
