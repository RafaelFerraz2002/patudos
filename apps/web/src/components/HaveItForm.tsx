'use client';

import { hasAnonymousContact, SIGHTING_NOTE_MAX } from '@patudos/shared';
import { useState } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import type { MapPoint } from './AlertMapClient';
import { FormStatus, Honeypot } from './FormStatus';
import { LocationPicker } from './LocationPicker';
import { usePublicForm, type FieldErrors } from './use-public-form';

/** Name of the free-text field in the API body: `note` (alert have-it) or `message` (QR find). */
export type NoteField = 'note' | 'message';
type Field = NoteField | 'contactPhone' | 'location';

/** Every visible string of the form; the defaults are the alert page's "Tenho este animal". */
export interface HaveItFormFields {
  title: string;
  intro: string;
  note: string;
  notePlaceholder: string;
  /** Shown when the note is longer than `noteMax`. */
  noteTooLong: string;
  phone: string;
  phoneHint: string;
  where: string;
  /** Who sees the location the visitor marks. */
  wherePrivacy: string;
  submit: string;
  submitting: string;
  /** After sending with a phone. */
  thanks: string;
  /** After sending without a phone: no promise that the owner will call. */
  thanksNoPhone: string;
  /** Shown when a failure has no more specific translation. */
  failed: string;
}

const DEFAULT_FIELDS: HaveItFormFields = {
  title: copy.form.haveItTitle,
  intro: copy.form.haveItIntro,
  note: copy.form.haveItNote,
  notePlaceholder: copy.form.haveItNotePlaceholder,
  noteTooLong: t('sightings.form.errors.note', { max: SIGHTING_NOTE_MAX }),
  phone: copy.form.haveItPhone,
  phoneHint: copy.form.haveItPhoneHint,
  where: copy.form.haveItWhere,
  wherePrivacy: copy.form.locationPrivacy,
  submit: copy.form.haveItSubmit,
  submitting: copy.form.haveItSubmitting,
  thanks: copy.form.haveItThanks,
  thanksNoPhone: copy.form.haveItThanksNoPhone,
  failed: t('sightings.form.errors.generic'),
};

const PHONE_RE = /^\+?[0-9 ]{9,20}$/;
const NOTE_MIN = 3;

interface Props {
  /** This site's route handler the form posts to. */
  url: string;
  /**
   * Where the location map opens. Without it the map only loads when the visitor asks for it
   * (or shares their location), centred on Portugal.
   */
  initialCenter?: MapPoint;
  /** Label overrides; anything left out keeps the alert page's copy. */
  fields?: Partial<HaveItFormFields>;
  /** Alert have-it: at least 3 characters (default). QR find: the message may be empty. */
  noteRequired?: boolean;
  noteField?: NoteField;
  noteMax?: number;
  /** Prefix of the input ids (`<prefix>-note`, `<prefix>-website`, …). */
  idPrefix?: string;
  /** Render the disclosure already open (the form is the page's main action). */
  defaultOpen?: boolean;
  /**
   * After a successful submission, with the location that was sent (null if none was marked),
   * before the picker is cleared: the collar page uses it for the nearest vets.
   */
  onSent?: (location: MapPoint | null) => void;
}

/**
 * "Tenho este animal" (alert page) / "Encontrei este animal" (collar QR page): message to the
 * owner, phone and optional location, anonymous. Without a phone the message needs 10+
 * characters (CONTACT_REQUIRED): nobody can answer an anonymous visitor otherwise.
 */
export function HaveItForm({
  url,
  initialCenter,
  fields: overrides,
  noteRequired = true,
  noteField = 'note',
  noteMax = SIGHTING_NOTE_MAX,
  idPrefix = 'haveit',
  defaultOpen = false,
  onSent,
}: Props) {
  const fields = { ...DEFAULT_FIELDS, ...overrides };
  const [location, setLocation] = useState<MapPoint | null>(null);
  const noteMessage = noteRequired ? copy.form.noteTooShort : fields.noteTooLong;
  const contactRequired = t('errors.CONTACT_REQUIRED');
  const {
    fieldErrors: errors,
    status,
    submitting,
    onSubmit,
    statusRef,
  } = usePublicForm<Field>({
    url,
    idPrefix,
    fieldOrder: [noteField, 'contactPhone', 'location'],
    fieldMessages: {
      note: noteMessage,
      message: noteMessage,
      contactPhone: copy.form.phoneInvalid,
      location: t('sightings.form.errors.location'),
    },
    successMessage: (body) =>
      (body as { contactPhone: string | null }).contactPhone ? fields.thanks : fields.thanksNoPhone,
    // Anonymous: the owner can only answer through the phone or what the message says.
    codeFields: { CONTACT_REQUIRED: { field: 'contactPhone', message: contactRequired } },
    fallbackMessage: fields.failed,
    onSuccess: () => {
      onSent?.(location);
      setLocation(null);
    },
    prepare: (data) => {
      const note = String(data.get(noteField) ?? '').trim();
      const phone = String(data.get('contactPhone') ?? '').trim();

      const errors: FieldErrors<Field> = {};
      if (noteRequired && note.length < NOTE_MIN) errors[noteField] = copy.form.noteTooShort;
      else if (note.length > noteMax) errors[noteField] = fields.noteTooLong;
      if (phone && !PHONE_RE.test(phone)) errors.contactPhone = copy.form.phoneInvalid;
      else if (!errors[noteField] && !hasAnonymousContact(note, phone))
        errors.contactPhone = contactRequired;
      if (Object.keys(errors).length > 0) return { errors };
      return {
        body: {
          [noteField]: noteRequired ? note : note || null,
          contactPhone: phone || null,
          location,
          website: String(data.get('website') ?? '') || undefined,
        },
      };
    },
  });

  const noteId = `${idPrefix}-${noteField}`;
  const phoneId = `${idPrefix}-contactPhone`;
  const noteError = errors[noteField];

  return (
    <details className="card disclosure disclosure--primary" open={defaultOpen || undefined}>
      <summary>{fields.title}</summary>
      <form onSubmit={onSubmit} noValidate aria-label={fields.title}>
        <p className="hint">{fields.intro}</p>

        <div className="field">
          <label htmlFor={noteId}>{fields.note}</label>
          <textarea
            id={noteId}
            name={noteField}
            rows={4}
            required={noteRequired}
            minLength={noteRequired ? NOTE_MIN : undefined}
            maxLength={noteMax}
            placeholder={fields.notePlaceholder}
            aria-invalid={noteError ? true : undefined}
            aria-describedby={noteError ? `${noteId}-error` : undefined}
          />
          {noteError && (
            <p id={`${noteId}-error`} className="field__error">
              {noteError}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor={phoneId}>{fields.phone}</label>
          <input
            id={phoneId}
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={errors.contactPhone ? true : undefined}
            aria-describedby={
              errors.contactPhone ? `${phoneId}-hint ${phoneId}-error` : `${phoneId}-hint`
            }
          />
          <p id={`${phoneId}-hint`} className="hint">
            {fields.phoneHint}
          </p>
          {errors.contactPhone && (
            <p id={`${phoneId}-error`} className="field__error">
              {errors.contactPhone}
            </p>
          )}
        </div>

        <LocationPicker
          id={`${idPrefix}-location`}
          legend={fields.where}
          initialCenter={initialCenter}
          value={location}
          onChange={setLocation}
          error={errors.location}
          privacyHint={fields.wherePrivacy}
        />

        <Honeypot id={`${idPrefix}-website`} label={copy.form.honeypot} />

        <FormStatus
          submitting={submitting}
          label={fields.submit}
          submittingLabel={fields.submitting}
          status={status}
          statusRef={statusRef}
        />
      </form>
    </details>
  );
}
