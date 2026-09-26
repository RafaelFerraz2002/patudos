import { apiUrl } from '@/lib/api';

/** Streams the printable A4 poster from the API (ACTIVE alerts only; errors pass through). */
export async function GET(_request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl()}/v1/public/alerts/${encodeURIComponent(slug)}/poster.pdf`, {
      cache: 'no-store',
    });
  } catch {
    return Response.json(
      { statusCode: 502, code: 'UPSTREAM', message: 'The API could not be reached' },
      { status: 502 },
    );
  }
  const headers = new Headers();
  for (const name of ['content-type', 'content-disposition', 'content-length']) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
