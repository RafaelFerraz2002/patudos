import type { Metadata } from 'next';
import { copy } from '../copy';
import type { LegalDocument } from './types';

/**
 * Metadata of a legal page: title, description, canonical path and, while the texts are a
 * draft (`LEGAL_DRAFT`), `noindex, nofollow` (decision 183).
 */
export function legalMetadata(doc: LegalDocument, path: string, draft: boolean): Metadata {
  return {
    title: { absolute: `${doc.title} — ${copy.brand}` },
    description: doc.description,
    alternates: { canonical: path },
    ...(draft ? { robots: { index: false, follow: false } } : {}),
  };
}
