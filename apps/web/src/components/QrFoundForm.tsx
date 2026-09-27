'use client';

import { QR_MESSAGE_MAX } from '@patudos/shared';
import { copy } from '@/lib/copy';
import { interpolate, t } from '@/lib/i18n';
import { HaveItForm } from './HaveItForm';

/**
 * "Encontrei este animal" on the collar QR page: the have-it form with the QR copy, an optional
 * message, and no map until the finder asks for one (there is no last-seen point to open on).
 */
export function QrFoundForm({ token, name }: { token: string; name: string }) {
  return (
    <HaveItForm
      url={`/api/qr/${encodeURIComponent(token)}/found`}
      idPrefix="found"
      noteField="message"
      noteRequired={false}
      noteMax={QR_MESSAGE_MAX}
      defaultOpen
      fields={{
        title: t('qr.found.title'),
        intro: t('qr.found.body', { name }),
        note: t('qr.found.message'),
        notePlaceholder: t('qr.found.messagePlaceholder'),
        noteTooLong: interpolate(copy.qr.messageTooLong, { max: QR_MESSAGE_MAX }),
        phone: t('qr.found.phone'),
        where: t('qr.found.location'),
        wherePrivacy: copy.qr.locationPrivacy,
        submit: t('qr.found.submit'),
        submitting: copy.qr.submitting,
        thanks: t('qr.found.thanks', { name }),
        failed: copy.qr.failed,
      }}
    />
  );
}
