'use client';

import { SIGHTING_NOTE_MAX } from '@patudos/shared';
import { useState } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import type { MapPoint } from './AlertMapClient';
import { FormStatus, Honeypot } from './FormStatus';
import { LocationPicker } from './LocationPicker';
import { usePublicForm, type FieldErrors } from './use-public-form';

type Field = 'note' | 'contactPhone' | 'location';

const PHONE_RE = /^\+?[0-9 ]{9,20}$/;
const FIELD_MESSAGES: Record<Field, string> = {
  note: copy.form.noteTooShort,
  contactPhone: copy.form.phoneInvalid,
  location: t('sightings.form.errors.location'),
};
const FIELD_ORDER: Field[] = ['note', 'contactPhone', 'location'];

/** "Tenho este animal": anonymous message to the owner, optional phone and location. */
export function HaveItForm({ slug, initialCenter }: { slug: string; initialCenter: MapPoint }) {
  const [location, setLocation] = useState<MapPoint | null>(null);
  const {
    fieldErrors: errors,
    status,
    submitting,
    onSubmit,
    statusRef,
  } = usePublicForm<Field>({
    url: `/api/alerts/${encodeURIComponent(slug)}/have-it`,
    idPrefix: 'haveit',
    fieldOrder: FIELD_ORDER,
    fieldMessages: FIELD_MESSAGES,
    successMessage: copy.form.haveItThanks,
    fallbackMessage: t('sightings.form.errors.generic'),
    onSuccess: () => setLocation(null),
    prepare: (data) => {
      const note = String(data.get('note') ?? '').trim();
      const phone = String(data.get('contactPhone') ?? '').trim();

      const errors: FieldErrors<Field> = {};
      if (note.length < 3) errors.note = copy.form.noteTooShort;
      else if (note.length > SIGHTING_NOTE_MAX) {
        errors.note = t('sightings.form.errors.note', { max: SIGHTING_NOTE_MAX });
      }
      if (phone && !PHONE_RE.test(phone)) errors.contactPhone = copy.form.phoneInvalid;
      if (Object.keys(errors).length > 0) return { errors };
      return {
        body: {
          note,
          contactPhone: phone || null,
          location,
          website: String(data.get('website') ?? '') || undefined,
        },
      };
    },
  });

  return (
    <details className="card disclosure">
      <summary>{copy.form.haveItTitle}</summary>
      <form onSubmit={onSubmit} noValidate aria-label={copy.form.haveItTitle}>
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

        <Honeypot id="haveit-website" label={copy.form.honeypot} />

        <FormStatus
          submitting={submitting}
          label={copy.form.haveItSubmit}
          submittingLabel={copy.form.haveItSubmitting}
          status={status}
          statusRef={statusRef}
        />
      </form>
    </details>
  );
}
