import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import { initI18n } from '@/i18n';
import { usePushPromptStore } from '@/notifications/push-prompt';
import { AlertPushBanner } from './AlertPushBanner';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
jest.mock('@/api/notifications', () => ({
  notificationsApi: { registerDevice: jest.fn(async () => undefined) },
}));

const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const getPermissions = Notifications.getPermissionsAsync as jest.Mock;
const requestPermissions = Notifications.requestPermissionsAsync as jest.Mock;
const permission = (status: string, canAskAgain = true) => ({
  granted: status === 'granted',
  status,
  canAskAgain,
});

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
});

describe('AlertPushBanner', () => {
  it('push off: explains and asks the system from the button', async () => {
    getPermissions.mockResolvedValue(permission('undetermined'));
    requestPermissions.mockResolvedValue(permission('granted'));
    await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);

    expect(
      await screen.findByText(
        'Ativa as notificações para saberes logo quando alguém vir Bolinhas.',
      ),
    ).toBeTruthy();
    // Not granted yet when asked; granted from then on.
    getPermissions
      .mockResolvedValueOnce(permission('undetermined'))
      .mockResolvedValue(permission('granted'));
    await fireEvent.press(screen.getByTestId('alert-push-banner-action'));
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('alert-push-banner')).toBeNull();
  });

  it('blocked for good: the button opens the settings app', async () => {
    getPermissions.mockResolvedValue(permission('denied', false));
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);

    expect(await screen.findByText('Abrir definições')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('alert-push-banner-action'));
    expect(openSettings).toHaveBeenCalled();
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it('closing it is remembered for this alert', async () => {
    getPermissions.mockResolvedValue(permission('denied'));
    await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);

    await fireEvent.press(await screen.findByLabelText('Fechar aviso das notificações'));
    expect(screen.queryByTestId('alert-push-banner')).toBeNull();
    expect(usePushPromptStore.getState().dismissedBanners).toEqual([ALERT_ID]);
  });

  it('push on: nothing', async () => {
    getPermissions.mockResolvedValue(permission('granted'));
    await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);
    await waitFor(() => expect(getPermissions).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('alert-push-banner')).toBeNull();
  });

  it('waits while the "why notifications" sheet is open (one prompt per moment)', async () => {
    getPermissions.mockResolvedValue(permission('undetermined'));
    usePushPromptStore.setState({ pending: 'alertCreated' });
    await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);
    await act(async () => {});
    expect(screen.queryByTestId('alert-push-banner')).toBeNull();

    await act(async () => usePushPromptStore.setState({ pending: null }));
    expect(await screen.findByTestId('alert-push-banner')).toBeTruthy();
  });

  it('held after a "no" on the post-publish sheet: hidden for this visit, back on the next', async () => {
    getPermissions.mockResolvedValue(permission('denied'));
    usePushPromptStore.setState({ bannerHeldFor: ALERT_ID });
    const first = await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);
    await waitFor(() => expect(getPermissions).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('alert-push-banner')).toBeNull();

    // Leaving the alert ends the visit.
    await first.unmount();
    expect(usePushPromptStore.getState().bannerHeldFor).toBeNull();
    await render(<AlertPushBanner alertId={ALERT_ID} animalName="Bolinhas" />);
    expect(await screen.findByTestId('alert-push-banner')).toBeTruthy();
  });
});
