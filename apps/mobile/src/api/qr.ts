import {
  type PublicQrFoundBody,
  publicQrPageSchema,
  qrInfoSchema,
  qrScanPageSchema,
} from '@patudos/shared';
import { z } from 'zod';
import { authedFetch } from './authed-fetch';
import { getApiBaseUrl } from './client';
import { fetchMaybeAuthed, withQuery } from './posts';

const scanCreatedSchema = z.object({ id: z.string() });

export const qrApi = {
  /** Owner only (404 ANIMAL_NOT_FOUND for anyone else). */
  info: (animalId: string) => authedFetch(`/v1/animals/${animalId}/qr`, { schema: qrInfoSchema }),
  /** New token: the old URL (and every printed tag) is 404 from now on. */
  regenerate: (animalId: string) =>
    authedFetch(`/v1/animals/${animalId}/qr/regenerate`, { method: 'POST', schema: qrInfoSchema }),
  scans: (animalId: string, cursor?: string) =>
    authedFetch(withQuery(`/v1/animals/${animalId}/qr/scans`, { cursor }), {
      schema: qrScanPageSchema,
    }),
  /** Public; the token only ever travels in the URL. */
  publicPage: (token: string) =>
    fetchMaybeAuthed(`/v1/public/qr/${encodeURIComponent(token)}`, { schema: publicQrPageSchema }),
  /**
   * "Encontrei este animal". Sent with the bearer when signed in so the scan records the
   * scanner (and the owner can be contacted through the QR_SCAN chat context); anonymous
   * otherwise. Resolves to the new scan id.
   */
  found: (token: string, body: PublicQrFoundBody) =>
    fetchMaybeAuthed(`/v1/public/qr/${encodeURIComponent(token)}/found`, {
      method: 'POST',
      body,
      schema: scanCreatedSchema,
    }),
  /**
   * `pngUrl`/`pdfUrl` from `qrInfoSchema` are API-relative paths; downloading them needs the
   * bearer token, so they are never handed to an image component directly.
   */
  absoluteUrl: (path: string) => `${getApiBaseUrl()}${path}`,
};
