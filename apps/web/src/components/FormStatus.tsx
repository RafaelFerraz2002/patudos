import type { RefObject } from 'react';
import type { FormStatusMessage } from './use-public-form';

interface Props {
  submitting: boolean;
  label: string;
  submittingLabel: string;
  status: FormStatusMessage;
  statusRef: RefObject<HTMLParagraphElement | null>;
}

/** Submit button plus the focusable aria-live message under it. */
export function FormStatus({ submitting, label, submittingLabel, status, statusRef }: Props) {
  return (
    <>
      <button type="submit" className="button" disabled={submitting}>
        {submitting ? submittingLabel : label}
      </button>
      <p
        ref={statusRef}
        tabIndex={-1}
        aria-live="polite"
        className={status ? (status.ok ? 'notice notice--ok' : 'notice notice--error') : 'notice'}
      >
        {status?.text}
      </p>
    </>
  );
}

/** Honeypot: off-screen and skipped by keyboards and screen readers; bots fill it in. */
export function Honeypot({ id, label }: { id: string; label: string }) {
  return (
    <div className="hp" aria-hidden="true">
      <label htmlFor={id}>{label}</label>
      <input id={id} name="website" type="text" tabIndex={-1} autoComplete="off" />
    </div>
  );
}
