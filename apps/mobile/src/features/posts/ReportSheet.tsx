import { type CreateReportBody } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { getErrorCode } from '@/features/auth/error-message';
import { reportErrorKey, reportReasonOptions, type ReportReason } from './report-reasons';
import { useReport } from './use-moderation';

interface Props {
  visible: boolean;
  onClose: () => void;
  target: Pick<CreateReportBody, 'targetType' | 'targetId'>;
  /** Called with the translated feedback to show in the host screen. */
  onResult: (result: { kind: 'success' | 'error'; text: string }) => void;
}

/** Reason picker: tapping a reason sends the report straight away. */
export function ReportSheet({ visible, onClose, target, onResult }: Props) {
  const { t } = useTranslation();
  const report = useReport();

  const send = (reason: ReportReason) => {
    report.mutate(
      { ...target, reason },
      {
        onSuccess: () => {
          onClose();
          onResult({ kind: 'success', text: t('social.report.success') });
        },
        onError: (err) => {
          onClose();
          onResult({ kind: 'error', text: t(reportErrorKey(getErrorCode(err))) });
        },
      },
    );
  };

  return (
    <ActionSheet
      visible={visible}
      onClose={onClose}
      title={t('social.report.title')}
      message={report.isPending ? t('social.report.sending') : t('social.report.prompt')}
      cancelLabel={t('common.cancel')}
      actions={reportReasonOptions().map((option) => ({
        key: option.key,
        label: t(option.labelKey),
        icon: 'flag-outline',
        disabled: report.isPending,
        onPress: () => send(option.key),
      }))}
    />
  );
}
