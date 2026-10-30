import { LEGAL_PATHS } from '@patudos/shared';
import type { Metadata } from 'next';
import { LegalDocument } from '@/components/LegalDocument';
import { legalMetadata } from '@/lib/legal/metadata';
import { LEGAL_DRAFT } from '@/lib/legal/status';
import { termsOfUse } from '@/lib/legal/terms';

// Static by construction (decision 191): the build fails if this page ever reads headers or
// calls the API.
export const dynamic = 'force-static';

export const metadata: Metadata = legalMetadata(termsOfUse, LEGAL_PATHS.terms, LEGAL_DRAFT);

export default function TermsPage() {
  return (
    <main>
      <LegalDocument doc={termsOfUse} draft={LEGAL_DRAFT} />
    </main>
  );
}
