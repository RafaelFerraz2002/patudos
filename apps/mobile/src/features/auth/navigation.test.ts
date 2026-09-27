import { goToProfile, safeRedirect } from './navigation';

function fakeRouter() {
  return {
    canDismiss: jest.fn(() => true),
    dismissAll: jest.fn(),
    dismissTo: jest.fn(),
    replace: jest.fn(),
  };
}

describe('safeRedirect', () => {
  it('keeps in-app paths only', () => {
    expect(safeRedirect('/q/abc')).toBe('/q/abc');
    expect(safeRedirect(undefined)).toBeNull();
    expect(safeRedirect('q/abc')).toBeNull();
    expect(safeRedirect('//evil.test/x')).toBeNull();
    expect(safeRedirect('/x?u=https://evil.test')).toBeNull();
    expect(safeRedirect(['/q/abc'])).toBeNull();
  });
});

describe('goToProfile', () => {
  it('lands on the profile tab without a redirect', () => {
    const router = fakeRouter();
    goToProfile(router as never);
    expect(router.dismissAll).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/(tabs)/profile');
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('goes back to the screen that asked for the sign-in', () => {
    const router = fakeRouter();
    goToProfile(router as never, '/q/tk1');
    expect(router.dismissTo).toHaveBeenCalledWith('/q/tk1');
    expect(router.replace).not.toHaveBeenCalled();
  });
});
