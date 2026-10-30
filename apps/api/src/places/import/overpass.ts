/**
 * The Overpass API query and request of the OSM places import. One query per run; the
 * Overpass usage policy asks for few, heavy queries off-peak (docs/operacoes.md §10).
 */
export const OVERPASS_QUERY = `[out:json][timeout:180];
area["ISO3166-1"="PT"][admin_level=2]->.pt;
( nwr["amenity"="veterinary"](area.pt); nwr["amenity"="animal_shelter"](area.pt); );
out center tags;`;

export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const USER_AGENT =
  'Patudos-places-import/1.0 (+https://github.com/RafaelFerraz2002/patudos)';
const TIMEOUT_MS = 240_000;
const RETRY_AFTER_MS = 60_000;
const RETRY_STATUSES = new Set([429, 504]);

export async function fetchOverpass(options: {
  url?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}): Promise<unknown> {
  const url = options.url ?? DEFAULT_OVERPASS_URL;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  for (let attempt = 1; ; attempt += 1) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'user-agent': USER_AGENT,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams({ data: OVERPASS_QUERY }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      const json = (await res.json()) as { remark?: unknown };
      // Overpass answers 200 with whatever it had when a query hits its own timeout or memory
      // limit, and says so only in "remark": never import such a partial list.
      if (typeof json.remark === 'string' && /error/i.test(json.remark)) {
        throw new Error(`Overpass returned a partial answer: ${json.remark}`);
      }
      return json;
    }
    if (attempt === 1 && RETRY_STATUSES.has(res.status)) {
      await sleep(RETRY_AFTER_MS);
      continue;
    }
    const body = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(
      `Overpass request failed with HTTP ${res.status}${attempt > 1 ? ' (after one retry)' : ''}: ${body}`,
    );
  }
}
