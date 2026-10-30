import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { initI18n } from '@/i18n';
import { usePushPromptStore } from './push-prompt';
import { PushPromptHost } from './PushPromptHost';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
jest.mock('@/api/notifications', () => ({
  notificationsApi: { registerDevice: jest.fn(async () => undefined) },
}));

const getPermissions = Notifications.getPermissionsAsync as jest.Mock;
const requestPermissions = Notifications.requestPermissionsAsync as jest.Mock;
const UNDETERMINED = { granted: false, status: 'undetermined', canAskAgain: true };

beforeAll(() => {
  initI18n();
});
beforeEach(() => {
  jest.clearAllMocks();
  usePushPromptStore.setState({
    declined: [],
    dismissedBanners: [],
    pending: null,
    pendingAlertId: null,
    bannerHeldFor: null,
  });
  getPermissions.mockResolvedValue(UNDETERMINED);
});

describe('PushPromptHost', () => {
  it('renders nothing until a moment is queued', async () => {
    await render(<PushPromptHost />);
    expect(screen.queryByText('Permitir notificações')).toBeNull();
  });

  it('explains before the system prompt, then asks; a refusal is remembered for that moment', async () => {
    requestPermissions.mockResolvedValue({ granted: false, status: 'denied', canAskAgain: true });
    await render(<PushPromptHost />);
    await act(async () => usePushPromptStore.getState().setPending('alertCreated'));

    expect(screen.getByText('Queres saber logo quando alguém o vir?')).toBeTruthy();
    expect(screen.getByText(/precisa de autorização para enviar notificações/)).toBeTruthy();
    expect(requestPermissions).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('push-prompt-allow'));
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(usePushPromptStore.getState()).toMatchObject({
      pending: null,
      declined: ['alertCreated'],
    });
  });

  it('granted: nothing is remembered as declined', async () => {
    requestPermissions.mockResolvedValue({ granted: true, status: 'granted', canAskAgain: true });
    await render(<PushPromptHost />);
    await act(async () => usePushPromptStore.getState().setPending('qrTag'));
    await fireEvent.press(screen.getByTestId('push-prompt-allow'));

    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(usePushPromptStore.getState().declined).toEqual([]);
  });

  it('"Agora não" closes without the system prompt and is remembered', async () => {
    await render(<PushPromptHost />);
    await act(async () => usePushPromptStore.getState().setPending('chatMessage'));
    await fireEvent.press(screen.getAllByText('Agora não')[0]!);

    expect(requestPermissions).not.toHaveBeenCalled();
    expect(usePushPromptStore.getState()).toMatchObject({
      pending: null,
      declined: ['chatMessage'],
    });
  });

  it('"Agora não" after publishing an alert holds that alert\'s banner for this visit only', async () => {
    await render(<PushPromptHost />);
    await act(async () =>
      usePushPromptStore.getState().setPending('alertCreated', { alertId: 'alert-1' }),
    );
    await fireEvent.press(screen.getAllByText('Agora não')[0]!);

    // Not dismissed for good: the persistent warning comes back on the next visit (PROD-01).
    expect(usePushPromptStore.getState()).toMatchObject({
      pending: null,
      pendingAlertId: null,
      bannerHeldFor: 'alert-1',
      dismissedBanners: [],
    });
  });

  it('the banner stays held while the system prompt is open and after a refusal there', async () => {
    let answer!: (value: object) => void;
    requestPermissions.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await render(<PushPromptHost />);
    await act(async () =>
      usePushPromptStore.getState().setPending('alertCreated', { alertId: 'alert-1' }),
    );
    await fireEvent.press(screen.getByTestId('push-prompt-allow'));
    // System dialog up: no banner flashing under it.
    expect(usePushPromptStore.getState().bannerHeldFor).toBe('alert-1');

    await act(async () => answer({ granted: false, status: 'denied', canAskAgain: true }));
    expect(usePushPromptStore.getState()).toMatchObject({
      bannerHeldFor: 'alert-1',
      dismissedBanners: [],
    });
  });
});
