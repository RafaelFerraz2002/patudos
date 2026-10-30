'use client';

import { useState } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import type { MapPoint } from './AlertMapClient';
import { FoundGuidance } from './FoundGuidance';
import { QrFoundForm } from './QrFoundForm';

/**
 * The collar page's finder block: "Encontrei este animal" and, under it, the nearest vets
 * ("Se não conseguires falar com o dono"). The finder's position is unknown until they tap
 * "Usar a minha localização" or send the form with a location marked — then the list loads
 * around that point. Nothing is kept: the point lives in this component's state only.
 */
export function QrFinder({ token, name }: { token: string; name: string }) {
  const [sentAt, setSentAt] = useState<MapPoint | null>(null);

  return (
    <>
      <section aria-label={t('qr.found.title')}>
        <QrFoundForm
          token={token}
          name={name}
          onSent={(location) => {
            if (location) setSentAt(location);
          }}
        />
      </section>

      <section aria-labelledby="guidance-title">
        <h2 id="guidance-title">{copy.qr.guidanceTitle}</h2>
        <FoundGuidance point={sentAt} showLocateButton />
      </section>
    </>
  );
}
