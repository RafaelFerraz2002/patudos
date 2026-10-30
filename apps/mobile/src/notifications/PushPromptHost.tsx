import { useTranslation } from 'react-i18next';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { requestPushPermission } from './push';
import { type PushPromptMoment, usePushPromptStore } from './push-prompt';

/**
 * The "why notifications" sheet queued by `askForPushAt` (mounted once, in the root layout, so
 * it survives the navigation that follows a submit). "Permitir notificações" shows the system
 * prompt and registers the device; "Agora não" — or refusing in the system prompt — is
 * remembered for that moment and never asked there again.
 */
export function PushPromptHost() {
  const { t } = useTranslation();
  const pending = usePushPromptStore((s) => s.pending);
  const setPending = usePushPromptStore((s) => s.setPending);
  const decline = usePushPromptStore((s) => s.decline);
  const dismissBanner = usePushPromptStore((s) => s.dismissBanner);

  // A "no" right after publishing an alert also closes that alert's banner: one ask per moment.
  const refuse = (moment: PushPromptMoment, alertId: string | null) => {
    decline(moment);
    if (alertId) dismissBanner(alertId);
  };
  const notNow = (moment: PushPromptMoment) => {
    const { pendingAlertId } = usePushPromptStore.getState();
    setPending(null);
    refuse(moment, pendingAlertId);
  };
  const allow = async (moment: PushPromptMoment) => {
    const { pendingAlertId } = usePushPromptStore.getState();
    // Closed first: the system dialog never shows on top of the sheet.
    setPending(null);
    const granted = await requestPushPermission();
    if (!granted) refuse(moment, pendingAlertId);
  };

  return (
    <ActionSheet
      visible={pending !== null}
      onClose={() => {
        if (pending) notNow(pending);
      }}
      title={pending ? t(`notifications.prompt.${pending}`) : undefined}
      message={t('zone.pushExplain')}
      cancelLabel={t('notifications.prompt.notNow')}
      actions={[
        {
          key: 'allow',
          testID: 'push-prompt-allow',
          label: t('zone.pushAllow'),
          icon: 'notifications-outline',
          onPress: () => {
            if (pending) void allow(pending);
          },
        },
      ]}
    />
  );
}
