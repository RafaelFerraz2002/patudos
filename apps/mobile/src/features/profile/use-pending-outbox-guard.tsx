import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/session-store';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Notice } from '@/components/ui/Notice';
import { flushOutbox } from '@/offline/outbox-runner';
import { outboxItemsFor, useOutbox } from '@/offline/outbox-store';
import { usePendingOutboxCount } from '@/offline/use-outbox';

/** Like `usePendingOutboxCount`: an item still being sent counts (the session end drops it). */
function pendingNow(userId: string | undefined): number {
  return outboxItemsFor(useOutbox.getState().items, userId).filter((i) => i.status !== 'failed')
    .length;
}

/**
 * Asks before an action that ends the session (sign out, delete the account) while this
 * user's offline outbox still has unsent emergency creations: ending the session drops
 * them. "Enviar primeiro" flushes the outbox and goes on only when nothing is left;
 * "Sair e apagar" goes on (the session end clears the outbox). Render `sheet` once.
 */
export function usePendingOutboxGuard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const userId = useSession((s) => s.user?.id);
  const pending = usePendingOutboxCount(userId);
  const proceedRef = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [stillPending, setStillPending] = useState(false);

  const guard = useCallback(
    (proceed: () => void) => {
      if (pending === 0) {
        proceed();
        return;
      }
      proceedRef.current = proceed;
      setStillPending(false);
      setOpen(true);
    },
    [pending],
  );

  const close = () => {
    if (sending) return;
    proceedRef.current = null;
    setOpen(false);
  };

  const goOn = () => {
    const proceed = proceedRef.current;
    proceedRef.current = null;
    setOpen(false);
    proceed?.();
  };

  const sendFirst = async () => {
    setSending(true);
    setStillPending(false);
    try {
      await flushOutbox({ queryClient });
    } catch {
      // Reported below as "still pending".
    } finally {
      setSending(false);
    }
    if (pendingNow(userId) === 0) goOn();
    else setStillPending(true);
  };

  const sheet = (
    <ActionSheet
      visible={open}
      onClose={close}
      title={t('auth.pendingOutbox.title', { count: pending })}
      message={t('auth.pendingOutbox.body')}
      cancelLabel={t('common.cancel')}
      actions={[
        {
          key: 'send',
          label: t('auth.pendingOutbox.sendFirst'),
          icon: 'cloud-upload-outline',
          loading: sending,
          disabled: sending,
          onPress: () => void sendFirst(),
        },
        {
          key: 'discard',
          label: t('auth.pendingOutbox.discard'),
          icon: 'trash-outline',
          destructive: true,
          disabled: sending,
          onPress: goOn,
        },
      ]}
    >
      {stillPending ? <Notice kind="error" text={t('auth.pendingOutbox.stillPending')} /> : null}
    </ActionSheet>
  );

  return { guard, sheet };
}
