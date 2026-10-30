import { t } from '@/lib/i18n';

/**
 * "Verificado" next to the name of a verified organization (the app's VerifiedBadge). The
 * seal is decorative; the word carries the meaning, and the title spells it out on hover.
 */
export function VerifiedBadge() {
  return (
    <span className="verified" title={t('org.badge.a11y')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M12 1.5 14.6 3.4l3.2-.2 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.2L12 22.5l-2.6-1.9-3.2.2-1-3.1-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.2z"
        />
        <path
          fill="none"
          stroke="var(--verified-on)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="m7.8 12.2 2.9 2.9 5.5-5.6"
        />
      </svg>
      {t('org.badge.label')}
    </span>
  );
}
