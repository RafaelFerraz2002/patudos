'use client';

import { useRef, useState, type FormEvent } from 'react';
import { copy } from '@/lib/copy';
import { submitPublicForm } from '@/lib/submit';
import { failureMessage } from './form-messages';

export type FieldErrors<F extends string> = Partial<Record<F, string>>;
export type FormStatusMessage = { ok: boolean; text: string } | null;

/** What a form's `prepare` returns: client-side errors, or the JSON body to send. */
export type Prepared<F extends string> = { errors: FieldErrors<F> } | { body: unknown };

export interface PublicFormOptions<F extends string> {
  /** This site's route handler, e.g. `/api/alerts/<slug>/sightings`. */
  url: string;
  /** Inputs have ids `${idPrefix}-${field}`; the first invalid one (in this order) gets focus. */
  idPrefix: string;
  fieldOrder: readonly F[];
  /** Messages shown when the server rejects a field (422 VALIDATION_ERROR details). */
  fieldMessages: Record<F, string>;
  /** Text after a successful submission; a function gets the body that was sent. */
  successMessage: string | ((body: unknown) => string);
  /** Shown when the failure has no more specific translation. */
  fallbackMessage: string;
  /**
   * API error codes that belong to one field (e.g. `SEEN_AT_IN_FUTURE` → `seenAt`): shown
   * under that field instead of in the status line, with the given message — pass the same
   * text `prepare` uses for the same check, so the browser and the API say the same thing.
   */
  codeFields?: Partial<Record<string, { field: F; message: string }>>;
  /** Validates the form data in the browser and builds the body. */
  prepare: (data: FormData) => Prepared<F>;
  /** Called after a successful submission (after the form is reset). */
  onSuccess?: () => void;
}

/**
 * State and focus handling shared by the anonymous forms: field errors (client or 422),
 * submitting flag, the aria-live status message, and focus on the first invalid field — or on
 * the status message after success / a non-field failure.
 */
export function usePublicForm<F extends string>(opts: PublicFormOptions<F>) {
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<F>>({});
  const [status, setStatus] = useState<FormStatusMessage>(null);
  const [submitting, setSubmitting] = useState(false);

  function focusFirst(errs: FieldErrors<F>) {
    const first = opts.fieldOrder.find((f) => errs[f]);
    if (first) document.getElementById(`${opts.idPrefix}-${first}`)?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const prepared = opts.prepare(new FormData(form));
    setStatus(null);
    if ('errors' in prepared) {
      setFieldErrors(prepared.errors);
      focusFirst(prepared.errors);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    const result = await submitPublicForm(opts.url, prepared.body);
    setSubmitting(false);

    if (result.kind === 'ok') {
      form.reset();
      opts.onSuccess?.();
      const text =
        typeof opts.successMessage === 'function'
          ? opts.successMessage(prepared.body)
          : opts.successMessage;
      setStatus({ ok: true, text });
    } else if (result.kind === 'invalid' && result.fields.length > 0) {
      const serverErrs: FieldErrors<F> = {};
      for (const f of result.fields) {
        if (f in opts.fieldMessages) serverErrs[f as F] = opts.fieldMessages[f as F];
      }
      setFieldErrors(serverErrs);
      setStatus({ ok: false, text: copy.form.fixErrors });
      focusFirst(serverErrs);
      return;
    } else if (result.kind === 'failed' && result.code && opts.codeFields?.[result.code]) {
      const { field, message } = opts.codeFields[result.code]!;
      const serverErrs = { [field]: message } as FieldErrors<F>;
      setFieldErrors(serverErrs);
      setStatus({ ok: false, text: copy.form.fixErrors });
      focusFirst(serverErrs);
      return;
    } else {
      setStatus({ ok: false, text: failureMessage(result, opts.fallbackMessage) });
    }
    statusRef.current?.focus();
  }

  return { fieldErrors, status, submitting, onSubmit, statusRef };
}
