import { getInitials } from './initials';

describe('getInitials', () => {
  it('uses first and last word', () => {
    expect(getInitials('Ana Maria Silva')).toBe('AS');
  });
  it('handles a single word and extra spaces', () => {
    expect(getInitials('  joão  ')).toBe('J');
  });
  it('falls back to ? when empty', () => {
    expect(getInitials('   ')).toBe('?');
  });
});
