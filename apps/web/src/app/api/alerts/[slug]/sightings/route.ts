import { publicSightingBodySchema } from '@patudos/shared';
import { forwardPublicPost } from '@/lib/public-post';

/** "Vi este animal" from the public page → `POST /v1/public/alerts/:slug/sightings`. */
export async function POST(request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  return forwardPublicPost(
    request,
    `/v1/public/alerts/${encodeURIComponent(slug)}/sightings`,
    publicSightingBodySchema,
  );
}
