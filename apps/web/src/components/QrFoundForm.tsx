'use client';

import { QR_MESSAGE_MAX } from '@patudos/shared';
import { copy } from '@/lib/copy';
import { interpolate, t } from '@/lib/i18n';
import type { MapPoint } from './AlertMapClient';
import { HaveItForm } from './HaveItForm';

/**
 * "Encontrei este animal" on the collar QR page: the have-it form with the QR copy, a phone or a
 * 10+ character message (anonymous), and no map until the finder asks for one (there is no
 * last-seen point to open on).
 */
export function QrFoundForm({
  token,
  name,
  onSent,
}: {
  token: string;
  name: string;
  /** The location the finder sent (null if none): see HaveItForm. */
  onSent?: (location: MapPoint | null) => void;
}) {
  return (
    <HaveItForm
      onSent={onSent}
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
        phone: copy.qr.phone,
        where: t('qr.found.location'),
        wherePrivacy: copy.qr.locationPrivacy,
        submit: t('qr.found.submit'),
        submitting: copy.qr.submitting,
        thanks: interpolate(copy.qr.thanks, { name }),
        thanksNoPhone: interpolate(copy.qr.thanksNoPhone, { name }),
        failed: copy.qr.failed,
      }}
    />
  );
}
