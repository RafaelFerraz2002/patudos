import { nextFabHidden } from './fab-visibility';

describe('nextFabHidden (DES-12: the "+" never sits on a card action while reading)', () => {
  it('hides while scrolling down past the top', () => {
    expect(nextFabHidden({ lastY: 100, y: 140, hidden: false })).toBe(true);
  });

  it('shows again on any clear scroll up', () => {
    expect(nextFabHidden({ lastY: 400, y: 380, hidden: true })).toBe(false);
  });

  it('always visible at the top of the list (and on overscroll)', () => {
    expect(nextFabHidden({ lastY: 30, y: 10, hidden: true })).toBe(false);
    expect(nextFabHidden({ lastY: 0, y: -20, hidden: true })).toBe(false);
  });

  it('ignores jitter of a few points', () => {
    expect(nextFabHidden({ lastY: 200, y: 203, hidden: false })).toBe(false);
    expect(nextFabHidden({ lastY: 200, y: 197, hidden: true })).toBe(true);
  });
});
