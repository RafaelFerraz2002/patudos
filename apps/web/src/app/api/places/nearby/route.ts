import { latLngSchema } from '@patudos/shared';
import { visitorIp } from '@/lib/api';
import { fetchNearbyPlaces } from '@/lib/places';
import { parseJsonBody, upstreamErrorResponse } from '@/lib/public-post';

const NO_STORE = { 'cache-control': 'no-store' };

/**
 * Found-animal guidance on the collar page: the visitor's position (from "Usar a minha
 * localização" or the point they just sent to the owner) → `GET /v1/places/nearby`.
 * POST so the coordinates never sit in a URL the browser or a proxy logs (R11); cut to 3
 * decimals before they leave this server and stored nowhere. A read: no honeypot. The API's
 * 422/429 pass through; anything unexpected is 502 UPSTREAM.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, latLngSchema);
  if (!body.ok) return body.response;

  try {
    const page = await fetchNearbyPlaces(body.data, visitorIp(request.headers));
    return Response.json(page, { headers: NO_STORE });
  } catch (err) {
    return upstreamErrorResponse(err);
  }
}
