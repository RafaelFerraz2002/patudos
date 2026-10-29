'use client';

import {
  SIGHTING_BEFORE_LOSS_TOLERANCE_MS,
  SIGHTING_NOTE_MAX,
  sightingSeenAtError,
} from '@patudos/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import { nowForDateTimeInput, SIGHTING_FORM_ANCHOR } from '@/lib/submit';
import type { MapPoint } from './AlertMapClient';
import { FormStatus, Honeypot } from './FormStatus';
import { LocationPicker } from './LocationPicker';
import { usePublicForm, type FieldErrors } from './use-public-form';

type Field = 'seenAt' | 'location' | 'note';
const FIELD_ORDER: Field[] = ['seenAt', 'location', 'note'];

const FIELD_MESSAGES: Record<Field, string> = {
  seenAt: t('sightings.form.errors.seenAt'),
  location: t('sightings.form.errors.location'),
  note: t('sightings.form.errors.note', { max: SIGHTING_NOTE_MAX }),
};

/**
 * Date errors (`sightingSeenAtError` in the browser, the same codes from the route handler or
 * the API): one message per code, shown under the date field on both paths.
 */
const SEEN_AT_ERRORS = {
  SEEN_AT_IN_FUTURE: {
    field: 'seenAt',
    message: t('sightings.form.errors.SEEN_AT_IN_FUTURE'),
  },
  SEEN_AT_BEFORE_LOSS: {
    field: 'seenAt',
    message: t('sightings.form.errors.SEEN_AT_BEFORE_LOSS'),
  },
} as const satisfies Record<string, { field: Field; message: string }>;

/**
 * "Vi este animal": anonymous sighting with time, map pin and an optional note. The time must
 * be at most a few minutes ahead and not over 7 days before `lastSeenAt` (the API's rule).
 */
export function SightingForm({
  slug,
  initialCenter,
  lastSeenAt,
}: {
  slug: string;
  initialCenter: MapPoint;
  lastSeenAt: string;
}) {
  const seenAtRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [location, setLocation] = useState<MapPoint | null>(null);
  const {
    fieldErrors: errors,
    status,
    submitting,
    onSubmit,
    statusRef,
  } = usePublicForm<Field>({
    url: `/api/alerts/${encodeURIComponent(slug)}/sightings`,
    idPrefix: 'sighting',
    fieldOrder: FIELD_ORDER,
    fieldMessages: FIELD_MESSAGES,
    successMessage: copy.form.sightingThanks,
    fallbackMessage: t('sightings.form.errors.generic'),
    codeFields: SEEN_AT_ERRORS,
    onSuccess: () => setLocation(null),
    prepare: (data) => {
      const seenAtRaw = String(data.get('seenAt') ?? '');
      const note = String(data.get('note') ?? '').trim();
      const seenAt = seenAtRaw ? new Date(seenAtRaw) : null;

      const errors: FieldErrors<Field> = {};
      if (!seenAt || Number.isNaN(seenAt.getTime())) errors.seenAt = FIELD_MESSAGES.seenAt;
      else {
        const dateError = sightingSeenAtError(seenAt, lastSeenAt);
        if (dateError) errors.seenAt = SEEN_AT_ERRORS[dateError].message;
      }
      if (!location) errors.location = FIELD_MESSAGES.location;
      if (note.length > SIGHTING_NOTE_MAX) errors.note = FIELD_MESSAGES.note;
      if (Object.keys(errors).length > 0 || !seenAt || !location) return { errors };
      return {
        body: {
          seenAt: seenAt.toISOString(),
          location,
          note: note || null,
          website: String(data.get('website') ?? '') || undefined,
        },
      };
    },
  });

  /** "Now" is set when the form is opened (not at render time, which would differ from SSR). */
  const prefillSeenAt = useCallback(() => {
    const input = seenAtRef.current;
    if (detailsRef.current?.open && input) {
      const now = nowForDateTimeInput();
      input.max = now;
      input.min = nowForDateTimeInput(
        new Date(Date.parse(lastSeenAt) - SIGHTING_BEFORE_LOSS_TOLERANCE_MS),
      );
      if (!input.value) input.value = now;
    }
  }, [lastSeenAt]);

  // A tap before hydration opens <details> natively and onToggle never fires for it. A link
  // to `#${SIGHTING_FORM_ANCHOR}` (collar QR page: "Vi este animal") opens the form directly.
  useEffect(() => {
    if (window.location.hash === `#${SIGHTING_FORM_ANCHOR}` && detailsRef.current) {
      detailsRef.current.open = true;
    }
    prefillSeenAt();
  }, [prefillSeenAt]);

  return (
    <details
      ref={detailsRef}
      id={SIGHTING_FORM_ANCHOR}
      className="card disclosure"
      onToggle={prefillSeenAt}
    >
      <summary>{t('alerts.detail.iSawIt')}</summary>
      <form onSubmit={onSubmit} noValidate aria-label={t('sightings.form.title')}>
        <p className="hint">{t('sightings.form.anonymous')}</p>

        <div className="field">
          <label htmlFor="sighting-seenAt">{t('sightings.form.seenAt')}</label>
          <input
            ref={seenAtRef}
            id="sighting-seenAt"
            name="seenAt"
            type="datetime-local"
            required
            aria-invalid={errors.seenAt ? true : undefined}
            aria-describedby={errors.seenAt ? 'sighting-seenAt-error' : undefined}
          />
          {errors.seenAt && (
            <p id="sighting-seenAt-error" className="field__error">
              {errors.seenAt}
            </p>
          )}
        </div>

        <LocationPicker
          id="sighting-location"
          legend={t('sightings.form.where')}
          initialCenter={initialCenter}
          value={location}
          onChange={setLocation}
          error={errors.location}
        />

        <div className="field">
          <label htmlFor="sighting-note">{t('sightings.form.note')}</label>
          <textarea
            id="sighting-note"
            name="note"
            rows={3}
            maxLength={SIGHTING_NOTE_MAX}
            placeholder={t('sightings.form.notePlaceholder')}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={errors.note ? 'sighting-note-error' : undefined}
          />
          {errors.note && (
            <p id="sighting-note-error" className="field__error">
              {errors.note}
            </p>
          )}
        </div>

        <Honeypot id="sighting-website" label={copy.form.honeypot} />

        <FormStatus
          submitting={submitting}
          label={t('sightings.form.submit')}
          submittingLabel={t('sightings.form.submitting')}
          status={status}
          statusRef={statusRef}
        />
      </form>
    </details>
  );
}
