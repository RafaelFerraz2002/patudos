import { LEGAL_PATHS } from '@patudos/shared';
import type { Metadata } from 'next';
import { LegalDocument } from '@/components/LegalDocument';
import { legalMetadata } from '@/lib/legal/metadata';
import { privacyPolicy } from '@/lib/legal/privacy';
import { LEGAL_DRAFT } from '@/lib/legal/status';

// Static by construction (decision 191): the build fails if this page ever reads headers or
// calls the API.
export const dynamic = 'force-static';

export const metadata: Metadata = legalMetadata(privacyPolicy, LEGAL_PATHS.privacy, LEGAL_DRAFT);

export default function PrivacyPage() {
  return (
    <main>
      <LegalDocument doc={privacyPolicy} draft={LEGAL_DRAFT} />
    </main>
  );
}
