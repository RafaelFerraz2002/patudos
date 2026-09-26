import { type Alert } from '@patudos/shared';
import { useMutation } from '@tanstack/react-query';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Share } from 'react-native';
import { chatApi } from '@/api/chat';
import { useSession } from '@/auth/session-store';
import { getErrorCode } from '@/features/auth/error-message';
import { useCancelAlert, useMarkFound } from './queries';
import { buildShareContent, downloadAndSharePoster } from './share';

export interface ActionNotice {
  kind: 'success' | 'error' | 'info';
  text: string;
}

/** Everything the alert detail screen can do, with the feedback to show as a Notice. */
export function useAlertActions(alert: Alert) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const markFoundMutation = useMarkFound(alert.id);
  const cancelMutation = useCancelAlert(alert.id);

  const fail = useCallback(
    (err: unknown) => {
      const generic = t('errors.INTERNAL_ERROR');
      const code = getErrorCode(err);
      setNotice({
        kind: 'error',
        text: code ? t(`errors.${code}`, { defaultValue: generic }) : generic,
      });
    },
    [t],
  );

  const share = useCallback(async () => {
    const content = buildShareContent(alert, {
      t,
      now: new Date(),
      locale: i18n.language,
      platform: Platform.OS,
    });
    try {
      await Share.share(content);
    } catch {
      // The user closed the sheet or the platform refused: nothing to report.
    }
  }, [alert, i18n.language, t]);

  const poster = useMutation({
    mutationFn: () => downloadAndSharePoster(alert.id, t('alerts.detail.poster')),
    onError: () => setNotice({ kind: 'error', text: t('alerts.detail.posterError') }),
  });

  const contact = useMutation({
    mutationFn: () => chatApi.start({ contextType: 'ALERT', contextId: alert.id }),
    // Route added with the chat screens (Task 11).
    onSuccess: (conversation) => router.push(`/chat/${conversation.id}` as Href),
    onError: fail,
  });

  const contactOwner = useCallback(() => {
    if (status !== 'signedIn') {
      router.push('/(auth)/login');
      return;
    }
    contact.mutate();
  }, [contact, router, status]);

  const markFound = useCallback(
    (createPost: boolean, onDone: () => void) => {
      markFoundMutation.mutate(
        { createPost },
        {
          onSuccess: ({ reunionPostId }) => {
            onDone();
            setNotice({ kind: 'success', text: t('alerts.detail.foundDone') });
            if (reunionPostId) {
              router.push({ pathname: '/posts/[id]', params: { id: reunionPostId } });
            }
          },
          onError: (err) => {
            onDone();
            fail(err);
          },
        },
      );
    },
    [fail, markFoundMutation, router, t],
  );

  const cancel = useCallback(
    (onDone: () => void) => {
      cancelMutation.mutate(undefined, {
        onSuccess: () => {
          onDone();
          setNotice({ kind: 'info', text: t('alerts.detail.cancelled') });
        },
        onError: (err) => {
          onDone();
          fail(err);
        },
      });
    },
    [cancelMutation, fail, t],
  );

  return {
    notice,
    setNotice,
    share,
    downloadPoster: () => poster.mutate(),
    posterPending: poster.isPending,
    contactOwner,
    contactPending: contact.isPending,
    markFound,
    markFoundPending: markFoundMutation.isPending,
    cancel,
    cancelPending: cancelMutation.isPending,
  };
}
