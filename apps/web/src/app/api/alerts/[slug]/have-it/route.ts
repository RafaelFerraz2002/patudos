import { publicHaveItBodySchema } from '@patudos/shared';
import { forwardPublicPost } from '@/lib/public-post';

/** "Tenho este animal" from the public page → `POST /v1/public/alerts/:slug/have-it`. */
export async function POST(request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  return forwardPublicPost(
    request,
    `/v1/public/alerts/${encodeURIComponent(slug)}/have-it`,
    publicHaveItBodySchema,
  );
}
