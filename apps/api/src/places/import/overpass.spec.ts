import { fetchOverpass, OVERPASS_QUERY, USER_AGENT } from './overpass.js';

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

describe('OVERPASS_QUERY', () => {
  it('asks for vets and shelters in Portugal (nodes, ways and relations, with centres)', () => {
    expect(OVERPASS_QUERY).toContain(
      'area["ISO3166-1"="PT"][admin_level=2]->.pt;',
    );
    expect(OVERPASS_QUERY).toContain('nwr["amenity"="veterinary"](area.pt);');
    expect(OVERPASS_QUERY).toContain(
      'nwr["amenity"="animal_shelter"](area.pt);',
    );
    expect(OVERPASS_QUERY).toContain('out center tags;');
  });
});

describe('fetchOverpass', () => {
  const url = 'https://overpass.example.org/api/interpreter';

  it('POSTs the form-encoded query with the User-Agent and returns the JSON', async () => {
    const calls: [string, RequestInit][] = [];
    const json = await fetchOverpass({
      url,
      fetchImpl: async (u, init) => {
        calls.push([String(u), init!]);
        return ok({ elements: [] });
      },
      sleep: async () => {},
    });
    expect(json).toEqual({ elements: [] });
    expect(calls).toHaveLength(1);
    const [u, init] = calls[0]!;
    expect(u).toBe(url);
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('user-agent')).toBe(USER_AGENT);
    expect(headers.get('content-type')).toBe(
      'application/x-www-form-urlencoded',
    );
    expect(new URLSearchParams(String(init.body)).get('data')).toBe(
      OVERPASS_QUERY,
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('retries once after a pause on 429/504, then gives up with a clear error', async () => {
    const waits: number[] = [];
    let n = 0;
    const json = await fetchOverpass({
      url,
      fetchImpl: async () =>
        ++n === 1
          ? new Response('busy', { status: 429 })
          : ok({ elements: [] }),
      sleep: async (ms) => void waits.push(ms),
    });
    expect(json).toEqual({ elements: [] });
    expect(waits).toEqual([60_000]);

    await expect(
      fetchOverpass({
        url,
        fetchImpl: async () => new Response('timeout', { status: 504 }),
        sleep: async () => {},
      }),
    ).rejects.toThrow(/Overpass.*504/);
  });

  it('does not retry other errors', async () => {
    let n = 0;
    await expect(
      fetchOverpass({
        url,
        fetchImpl: async () => {
          n += 1;
          return new Response('bad query', { status: 400 });
        },
        sleep: async () => {},
      }),
    ).rejects.toThrow(/400/);
    expect(n).toBe(1);
  });

  it('refuses a partial answer (runtime error in "remark")', async () => {
    await expect(
      fetchOverpass({
        url,
        fetchImpl: async () =>
          ok({
            elements: [{ type: 'node' }],
            remark:
              'runtime error: Query timed out in "query" at line 3 after 181 seconds.',
          }),
        sleep: async () => {},
      }),
    ).rejects.toThrow(/partial/);
  });
});
