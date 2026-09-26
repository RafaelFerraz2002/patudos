'use client';

import { SIGHTING_NOTE_MAX } from '@patudos/shared';
import { useRef, useState, type FormEvent, type SyntheticEvent } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import { nowForDateTimeInput, submitPublicForm } from '@/lib/submit';
import type { MapPoint } from './AlertMapClient';
import { failureMessage } from './form-messages';
import { LocationPicker } from './LocationPicker';

type Field = 'seenAt' | 'location' | 'note';
type Errors = Partial<Record<Field, string>>;

const FIELD_MESSAGES: Record<Field, string> = {
  seenAt: t('sightings.form.errors.seenAt'),
  location: t('sightings.form.errors.location'),
  note: t('sightings.form.errors.note', { max: SIGHTING_NOTE_MAX }),
};

/** "Vi este animal": anonymous sighting with time, map pin and an optional note. */
export function SightingForm({ slug, initialCenter }: { slug: string; initialCenter: MapPoint }) {
  const formRef = useRef<HTMLFormElement>(null);
  const seenAtRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [location, setLocation] = useState<MapPoint | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /** "Now" is set when the form is opened (not at render time, which would differ from SSR). */
  function onToggle(e: SyntheticEvent<HTMLDetailsElement>) {
    const input = seenAtRef.current;
    if (e.currentTarget.open && input) {
      const now = nowForDateTimeInput();
      input.max = now;
      if (!input.value) input.value = now;
    }
  }

  function focusFirst(errs: Errors) {
    const first = (['seenAt', 'location', 'note'] as const).find((f) => errs[f]);
    if (first) document.getElementById(`sighting-${first}`)?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const seenAtRaw = String(data.get('seenAt') ?? '');
    const note = String(data.get('note') ?? '').trim();
    const seenAt = seenAtRaw ? new Date(seenAtRaw) : null;

    const errs: Errors = {};
    if (!seenAt || Number.isNaN(seenAt.getTime())) errs.seenAt = FIELD_MESSAGES.seenAt;
    if (!location) errs.location = FIELD_MESSAGES.location;
    if (note.length > SIGHTING_NOTE_MAX) errs.note = FIELD_MESSAGES.note;
    setErrors(errs);
    setStatus(null);
    if (Object.keys(errs).length > 0 || !seenAt || !location) {
      focusFirst(errs);
      return;
    }

    setSubmitting(true);
    const result = await submitPublicForm(`/api/alerts/${encodeURIComponent(slug)}/sightings`, {
      seenAt: seenAt.toISOString(),
      location,
      note: note || null,
      website: String(data.get('website') ?? '') || undefined,
    });
    setSubmitting(false);

    if (result.kind === 'ok') {
      formRef.current?.reset();
      setLocation(null);
      setStatus({ ok: true, text: copy.form.sightingThanks });
    } else if (result.kind === 'invalid' && result.fields.length > 0) {
      const serverErrs: Errors = {};
      for (const f of result.fields) {
        if (f in FIELD_MESSAGES) serverErrs[f as Field] = FIELD_MESSAGES[f as Field];
      }
      setErrors(serverErrs);
      setStatus({ ok: false, text: copy.form.fixErrors });
      focusFirst(serverErrs);
      return;
    } else {
      setStatus({ ok: false, text: failureMessage(result, t('sightings.form.errors.generic')) });
    }
    statusRef.current?.focus();
  }

  return (
    <details className="card disclosure" onToggle={onToggle}>
      <summary>{t('alerts.detail.iSawIt')}</summary>
      <form ref={formRef} onSubmit={onSubmit} noValidate aria-label={t('sightings.form.title')}>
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

        <div className="hp" aria-hidden="true">
          <label htmlFor="sighting-website">{copy.form.honeypot}</label>
          <input
            id="sighting-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        <button type="submit" className="button" disabled={submitting}>
          {submitting ? t('sightings.form.submitting') : t('sightings.form.submit')}
        </button>
        <p
          ref={statusRef}
          tabIndex={-1}
          aria-live="polite"
          className={status ? (status.ok ? 'notice notice--ok' : 'notice notice--error') : 'notice'}
        >
          {status?.text}
        </p>
      </form>
    </details>
  );
}
