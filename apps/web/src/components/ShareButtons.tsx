'use client';

import { useState } from 'react';
import { copy } from '@/lib/copy';
import { interpolate, t } from '@/lib/i18n';

interface Props {
  shareUrl: string;
  /** Full share message; it already ends with the link (`alerts.detail.shareText`). */
  text: string;
  /** Link to the printable poster (ACTIVE alerts only). */
  posterHref?: string;
}

export function ShareButtons({ shareUrl, text, posterHref }: Props) {
  const [message, setMessage] = useState('');

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setMessage(t('alerts.detail.copiedLink'));
    } catch {
      setMessage(interpolate(copy.share.copyFailed, { url: shareUrl }));
    }
  }

  return (
    <div className="share">
      <a
        className="button button--secondary"
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {copy.share.whatsapp}
        <span className="visually-hidden"> {copy.share.newWindow}</span>
      </a>
      <a
        className="button button--secondary"
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {copy.share.facebook}
        <span className="visually-hidden"> {copy.share.newWindow}</span>
      </a>
      <button type="button" className="button button--secondary" onClick={copyLink}>
        {copy.share.copyLink}
      </button>
      {posterHref && (
        <a className="button button--secondary" href={posterHref}>
          {t('alerts.detail.poster')}
        </a>
      )}
      <p className="notice" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
