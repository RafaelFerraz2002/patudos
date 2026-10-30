import * as Notifications from 'expo-notifications';
import {
  askForPushAt,
  DISMISSED_BANNERS_MAX,
  shouldPromptForPush,
  shouldShowPushBanner,
  usePushPromptStore,
} from './push-prompt';

const getPermissions = Notifications.getPermissionsAsync as jest.Mock;
const permission = (status: string, canAskAgain = true) => ({
  granted: status === 'granted',
  status,
  canAskAgain,
});

beforeEach(() => {
  usePushPromptStore.setState({ declined: [], dismissedBanners: [], pending: null });
  getPermissions.mockReset();
});

describe('shouldPromptForPush', () => {
  it('asks only while the system can still show its prompt', () => {
    expect(shouldPromptForPush('undetermined', 'alertCreated', [])).toBe(true);
    expect(shouldPromptForPush('denied', 'alertCreated', [])).toBe(true);
    for (const state of ['granted', 'blocked', 'loading'] as const)
      expect(shouldPromptForPush(state, 'alertCreated', [])).toBe(false);
  });

  it('never asks again at a moment where the user said no; other moments still ask', () => {
    expect(shouldPromptForPush('undetermined', 'qrTag', ['qrTag'])).toBe(false);
    expect(shouldPromptForPush('undetermined', 'chatMessage', ['qrTag'])).toBe(true);
  });
});

describe('shouldShowPushBanner', () => {
  it('shows while push is off (blocked included) until dismissed', () => {
    for (const state of ['undetermined', 'denied', 'blocked'] as const) {
      expect(shouldShowPushBanner(state, false)).toBe(true);
      expect(shouldShowPushBanner(state, true)).toBe(false);
    }
    expect(shouldShowPushBanner('granted', false)).toBe(false);
    expect(shouldShowPushBanner('loading', false)).toBe(false);
  });
});

describe('askForPushAt', () => {
  it('queues the explanation sheet when the permission can be asked', async () => {
    getPermissions.mockResolvedValue(permission('undetermined'));
    await askForPushAt('alertCreated');
    expect(usePushPromptStore.getState().pending).toBe('alertCreated');
  });

  it('does nothing when granted, blocked, or declined at that moment', async () => {
    getPermissions.mockResolvedValue(permission('granted'));
    await askForPushAt('alertCreated');
    getPermissions.mockResolvedValue(permission('denied', false));
    await askForPushAt('alertCreated');
    getPermissions.mockResolvedValue(permission('undetermined'));
    usePushPromptStore.getState().decline('foundReport');
    await askForPushAt('foundReport');
    expect(usePushPromptStore.getState().pending).toBeNull();
  });

  it('remembers which alert the sheet was asked for', async () => {
    getPermissions.mockResolvedValue(permission('undetermined'));
    await askForPushAt('alertCreated', { alertId: 'alert-1' });
    expect(usePushPromptStore.getState()).toMatchObject({
      pending: 'alertCreated',
      pendingAlertId: 'alert-1',
    });
  });

  it('never replaces a sheet already queued', async () => {
    getPermissions.mockResolvedValue(permission('undetermined'));
    usePushPromptStore.setState({ pending: 'qrTag' });
    await askForPushAt('chatMessage');
    expect(usePushPromptStore.getState().pending).toBe('qrTag');
  });
});

describe('usePushPromptStore', () => {
  it('remembers each declined moment once and the last dismissed banners', () => {
    const store = usePushPromptStore.getState();
    store.decline('qrTag');
    store.decline('qrTag');
    expect(usePushPromptStore.getState().declined).toEqual(['qrTag']);
    for (let i = 0; i <= DISMISSED_BANNERS_MAX; i++) store.dismissBanner(`a${i}`);
    const dismissed = usePushPromptStore.getState().dismissedBanners;
    expect(dismissed).toHaveLength(DISMISSED_BANNERS_MAX);
    expect(dismissed).not.toContain('a0');
    expect(dismissed.at(-1)).toBe(`a${DISMISSED_BANNERS_MAX}`);
  });
});
