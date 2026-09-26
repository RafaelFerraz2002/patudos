import { pushStateOf } from './use-push-permission';

describe('pushStateOf', () => {
  it('maps the expo-notifications permission to what the screen shows', () => {
    expect(pushStateOf({ granted: true, status: 'granted' as never, canAskAgain: true })).toBe(
      'granted',
    );
    expect(
      pushStateOf({ granted: false, status: 'undetermined' as never, canAskAgain: true }),
    ).toBe('undetermined');
    expect(pushStateOf({ granted: false, status: 'denied' as never, canAskAgain: true })).toBe(
      'denied',
    );
    expect(pushStateOf({ granted: false, status: 'denied' as never, canAskAgain: false })).toBe(
      'blocked',
    );
  });
});
