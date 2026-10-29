import { anonymousQrFoundBodySchema, publicSightingCreatedSchema } from '@patudos/shared';
import { forwardPublicPost } from '@/lib/public-post';

/**
 * "Encontrei este animal" from the collar QR page → `POST /v1/public/qr/:token/found`. Always
 * anonymous: a phone or a 10+ character message (422 CONTACT_REQUIRED, like the API).
 * The API answers 201 `{ id }`, 204 for the honeypot, and 404 for an unknown/regenerated
 * token; all passed through.
 */
export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return forwardPublicPost(
    request,
    `/v1/public/qr/${encodeURIComponent(token)}/found`,
    anonymousQrFoundBodySchema,
    publicSightingCreatedSchema,
  );
}
