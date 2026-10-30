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

  it('"Agora não" after publishing an alert also closes that alert\'s banner (one ask per moment)', async () => {
    await render(<PushPromptHost />);
    await act(async () =>
      usePushPromptStore.getState().setPending('alertCreated', { alertId: 'alert-1' }),
    );
    await fireEvent.press(screen.getAllByText('Agora não')[0]!);

    expect(usePushPromptStore.getState()).toMatchObject({
      pending: null,
      pendingAlertId: null,
      dismissedBanners: ['alert-1'],
    });
  });

  it('refusing in the system prompt after publishing an alert closes its banner too', async () => {
    requestPermissions.mockResolvedValue({ granted: false, status: 'denied', canAskAgain: true });
    await render(<PushPromptHost />);
    await act(async () =>
      usePushPromptStore.getState().setPending('alertCreated', { alertId: 'alert-1' }),
    );
    await fireEvent.press(screen.getByTestId('push-prompt-allow'));
    expect(usePushPromptStore.getState().dismissedBanners).toEqual(['alert-1']);
  });
});
