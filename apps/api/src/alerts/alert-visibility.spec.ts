import { activeAlertVisibleTo } from './alert-visibility.js';

const OWNER = 'owner';

describe('activeAlertVisibleTo', () => {
  it('shows the ACTIVE alert to its owner and to anonymous viewers', () => {
    expect(activeAlertVisibleTo(OWNER, OWNER, [])).toBe(true);
    expect(activeAlertVisibleTo(OWNER, null, [])).toBe(true);
  });

  it('shows it to a viewer the owner is not hidden from', () => {
    expect(activeAlertVisibleTo(OWNER, 'viewer', ['someone-else'])).toBe(true);
  });

  it('hides it when viewer and owner are blocked either way (like alertVisibleWhere)', () => {
    expect(activeAlertVisibleTo(OWNER, 'viewer', [OWNER])).toBe(false);
  });
});
