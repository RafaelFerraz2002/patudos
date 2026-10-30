import { useTranslation } from 'react-i18next';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { requestPushPermission } from './push';
import { type PushPromptMoment, usePushPromptStore } from './push-prompt';

/**
 * The "why notifications" sheet queued by `askForPushAt` (mounted once, in the root layout, so
 * it survives the navigation that follows a submit). "Permitir notificações" shows the system
 * prompt and registers the device; "Agora não" — or refusing in the system prompt — is
 * remembered for that moment and never asked there again. Right after publishing an alert, that
 * alert's "Ativa as notificações" banner is held for the rest of the visit (decision 66).
 */
export function PushPromptHost() {
  const { t } = useTranslation();
  const pending = usePushPromptStore((s) => s.pending);
  const setPending = usePushPromptStore((s) => s.setPending);
  const decline = usePushPromptStore((s) => s.decline);
  const holdBanner = usePushPromptStore((s) => s.holdBanner);

  const notNow = (moment: PushPromptMoment) => {
    const { pendingAlertId } = usePushPromptStore.getState();
    holdBanner(pendingAlertId);
    setPending(null);
    decline(moment);
  };
  const allow = async (moment: PushPromptMoment) => {
    const { pendingAlertId } = usePushPromptStore.getState();
    // The alert's banner stays away while the system dialog is up (and after a "no" there).
    holdBanner(pendingAlertId);
    // Closed first: the system dialog never shows on top of the sheet.
    setPending(null);
    const granted = await requestPushPermission();
    if (!granted) decline(moment);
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
