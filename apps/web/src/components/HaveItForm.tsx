'use client';

import { SIGHTING_NOTE_MAX } from '@patudos/shared';
import { useRef, useState, type FormEvent } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import { submitPublicForm } from '@/lib/submit';
import type { MapPoint } from './AlertMapClient';
import { failureMessage } from './form-messages';
import { LocationPicker } from './LocationPicker';

type Field = 'note' | 'contactPhone' | 'location';
type Errors = Partial<Record<Field, string>>;

const PHONE_RE = /^\+?[0-9 ]{9,20}$/;
const FIELD_MESSAGES: Record<Field, string> = {
  note: copy.form.noteTooShort,
  contactPhone: copy.form.phoneInvalid,
  location: t('sightings.form.errors.location'),
};
const FIELD_ORDER: Field[] = ['note', 'contactPhone', 'location'];

/** "Tenho este animal": anonymous message to the owner, optional phone and location. */
export function HaveItForm({ slug, initialCenter }: { slug: string; initialCenter: MapPoint }) {
  const formRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [location, setLocation] = useState<MapPoint | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function focusFirst(errs: Errors) {
    const first = FIELD_ORDER.find((f) => errs[f]);
    if (first) document.getElementById(`haveit-${first}`)?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const note = String(data.get('note') ?? '').trim();
    const phone = String(data.get('contactPhone') ?? '').trim();

    const errs: Errors = {};
    if (note.length < 3) errs.note = copy.form.noteTooShort;
    else if (note.length > SIGHTING_NOTE_MAX) {
      errs.note = t('sightings.form.errors.note', { max: SIGHTING_NOTE_MAX });
    }
    if (phone && !PHONE_RE.test(phone)) errs.contactPhone = copy.form.phoneInvalid;
    setErrors(errs);
    setStatus(null);
    if (Object.keys(errs).length > 0) {
      focusFirst(errs);
      return;
    }

    setSubmitting(true);
    const result = await submitPublicForm(`/api/alerts/${encodeURIComponent(slug)}/have-it`, {
      note,
      contactPhone: phone || null,
      location,
      website: String(data.get('website') ?? '') || undefined,
    });
    setSubmitting(false);

    if (result.kind === 'ok') {
      formRef.current?.reset();
      setLocation(null);
      setStatus({ ok: true, text: copy.form.haveItThanks });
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
    <details className="card disclosure">
      <summary>{copy.form.haveItTitle}</summary>
      <form ref={formRef} onSubmit={onSubmit} noValidate aria-label={copy.form.haveItTitle}>
        <p className="hint">{copy.form.haveItIntro}</p>

        <div className="field">
          <label htmlFor="haveit-note">{copy.form.haveItNote}</label>
          <textarea
            id="haveit-note"
            name="note"
            rows={4}
            required
            minLength={3}
            maxLength={SIGHTING_NOTE_MAX}
            placeholder={copy.form.haveItNotePlaceholder}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={errors.note ? 'haveit-note-error' : undefined}
          />
          {errors.note && (
            <p id="haveit-note-error" className="field__error">
              {errors.note}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="haveit-contactPhone">{copy.form.haveItPhone}</label>
          <input
            id="haveit-contactPhone"
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={errors.contactPhone ? true : undefined}
            aria-describedby={
              errors.contactPhone
                ? 'haveit-contactPhone-hint haveit-contactPhone-error'
                : 'haveit-contactPhone-hint'
            }
          />
          <p id="haveit-contactPhone-hint" className="hint">
            {copy.form.haveItPhoneHint}
          </p>
          {errors.contactPhone && (
            <p id="haveit-contactPhone-error" className="field__error">
              {errors.contactPhone}
            </p>
          )}
        </div>

        <LocationPicker
          id="haveit-location"
          legend={copy.form.haveItWhere}
          initialCenter={initialCenter}
          value={location}
          onChange={setLocation}
          error={errors.location}
        />

        <div className="hp" aria-hidden="true">
          <label htmlFor="haveit-website">{copy.form.honeypot}</label>
          <input id="haveit-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>

        <button type="submit" className="button" disabled={submitting}>
          {submitting ? copy.form.haveItSubmitting : copy.form.haveItSubmit}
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
