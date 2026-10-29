import { type QrInfo } from '@patudos/shared';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Share } from 'react-native';
import { chatApi } from '@/api/chat';
import { getErrorCode } from '@/features/auth/error-message';
import { askForPushAt } from '@/notifications/push-prompt';
import { useRegenerateQr } from './queries';
import { downloadAndShareQrTag } from './share';

export interface QrNotice {
  kind: 'success' | 'error' | 'info';
  text: string;
}

/** What the owner QR screen can do, with the feedback to show as a Notice. */
export function useQrActions(animalId: string, info: QrInfo | undefined) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<QrNotice | null>(null);
  const regenerateMutation = useRegenerateQr(animalId);

  const tag = useMutation({
    mutationFn: () => {
      if (!info) throw new Error('QR info not loaded');
      return downloadAndShareQrTag(animalId, info.pdfUrl, t('qr.share'));
    },
    // The tag is about to go on the collar: the moment to make sure the finder's note reaches
    // the owner as a push (PROD-01).
    onSuccess: () => void askForPushAt('qrTag'),
    onError: () => setNotice({ kind: 'error', text: t('qr.shareError') }),
  });

  const shareLink = useCallback(async () => {
    if (!info) return;
    try {
      // iOS shows `url` as a rich link; Android ignores it and needs it in the message.
      await Share.share(Platform.OS === 'ios' ? { url: info.url } : { message: info.url });
    } catch {
      // The user closed the sheet or the platform refused: nothing to report.
    }
  }, [info]);

  const regenerate = useCallback(
    (onDone: () => void) => {
      regenerateMutation.mutate(undefined, {
        onSuccess: () => {
          onDone();
          setNotice({ kind: 'success', text: t('qr.regenerated') });
        },
        onError: (err) => {
          onDone();
          const generic = t('errors.INTERNAL_ERROR');
          const code = getErrorCode(err);
          setNotice({
            kind: 'error',
            text: code ? t(`errors.${code}`, { defaultValue: generic }) : generic,
          });
        },
      });
    },
    [regenerateMutation, t],
  );

  return {
    notice,
    shareTag: () => {
      setNotice(null);
      tag.mutate();
    },
    shareTagPending: tag.isPending,
    shareLink,
    regenerate,
    regeneratePending: regenerateMutation.isPending,
  };
}

/**
 * "Falar com o dono" after a find sent from the app. The chat context is the caller's own
 * scan (`QR_SCAN` + scan id), never the animal id.
 */
export function useContactOwnerFromScan() {
  const router = useRouter();
  return useMutation({
    mutationFn: (scanId: string) => chatApi.start({ contextType: 'QR_SCAN', contextId: scanId }),
    onSuccess: (conversation) =>
      router.push({ pathname: '/chat/[id]', params: { id: conversation.id } }),
  });
}
