// @vitest-environment jsdom
import { OSM_COPYRIGHT_URL, type NearbyPlace, type NearbyPlacePage } from '@patudos/shared';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapPoint } from './AlertMapClient';
import { FoundGuidance } from './FoundGuidance';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ORG: NearbyPlace = {
  id: '22222222-2222-4222-8222-222222222222',
  source: 'ORG',
  kind: 'SHELTER',
  name: 'Associação Patas de Exemplo',
  addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
  location: { lat: 41.1525, lng: -8.6183 },
  phone: '+351200000001',
  website: null,
  openingHours: 'Segunda a sexta: 10h–18h\nSábado: 10h–13h',
  distanceKm: 0.3,
  org: {
    id: '33333333-3333-4333-8333-333333333333',
    publicSlug: 'associacao-patas-de-exemplo',
    name: 'Associação Patas de Exemplo',
    kind: 'ASSOCIATION',
    logo: null,
    verified: true,
  },
};
const OSM: NearbyPlace = {
  id: '11111111-1111-4111-8111-111111111111',
  source: 'OSM',
  kind: 'KENNEL',
  name: 'Centro de Recolha Oficial de Exemplo',
  addressText: null,
  location: { lat: 41.2, lng: -8.6 },
  phone: null,
  website: null,
  openingHours: 'Mo-Fr 09:00-19:00; Sa 09:00-13:00',
  distanceKm: 9,
  org: null,
};
const pageOf = (...items: NearbyPlace[]): NearbyPlacePage => ({ items, nextCursor: null });

const TITLE = 'Leva-o a um veterinário para ler o microchip';
const LOCATE = 'Ver veterinários perto de mim';
const CALL_FIRST = 'Liga antes de ires para confirmar que estão abertos e que leem o microchip.';
const ERROR = 'Não foi possível carregar os locais.';
const DENIED =
  'Não conseguimos saber onde estás. Verifica a permissão de localização do navegador.';

const fetchMock = vi.fn<typeof fetch>();
const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>();
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  fetchMock.mockReset();
  getCurrentPosition.mockReset();
  vi.unstubAllGlobals();
});

type Props = Parameters<typeof FoundGuidance>[0];
async function render(props: Props) {
  await act(async () => root.render(createElement(FoundGuidance, props)));
}

const text = () => container.textContent ?? '';
const items = () => [...container.querySelectorAll('ol > li')];
const button = (name: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === name);
const click = (el: HTMLElement | undefined) =>
  act(async () => {
    if (!el) throw new Error('element not found');
    el.click();
  });
const placesAnswer = (page: NearbyPlacePage) =>
  new Response(JSON.stringify(page), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
const sentBody = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call]![1]?.body)) as unknown;

describe('FoundGuidance', () => {
  it('lists organizations and OSM places nearest first, with contact links and the ODbL attribution', async () => {
    await render({ initial: pageOf(ORG, OSM), showLocateButton: false });

    expect(container.querySelector('h3')?.textContent).toBe(TITLE);
    expect(text()).toContain('Cães, gatos e furões têm microchip obrigatório em Portugal.');
    const [org, osm] = items();
    expect(items()).toHaveLength(2);

    const profile = org!.querySelector('a[href="/o/associacao-patas-de-exemplo"]');
    expect(profile?.textContent).toBe('Associação Patas de Exemplo');
    expect(org!.querySelector('.verified')?.textContent).toBe('Verificado');
    expect(org!.textContent).toContain('Associação · 0,3 km');
    expect(org!.textContent).toContain('Rua do Exemplo, 100, 4000-000 Porto');
    expect(org!.textContent).toContain('Segunda a sexta: 10h–18h · Sábado: 10h–13h');
    // The number itself is on the page (a tel: link does nothing on a desktop).
    expect(org!.textContent).toContain('+351 200 000 001');
    const call = org!.querySelector('a[href="tel:+351200000001"]');
    expect(call?.textContent).toBe('Ligar');
    expect(call?.getAttribute('aria-label')).toBe('Ligar para Associação Patas de Exemplo');
    const directions = org!.querySelector<HTMLAnchorElement>(
      'a[href="https://www.google.com/maps/dir/?api=1&destination=41.1525,-8.6183"]',
    );
    expect(directions?.getAttribute('target')).toBe('_blank');
    expect(directions?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(directions?.getAttribute('aria-label')).toMatch(
      /^Como chegar a Associação Patas de Exemplo/,
    );

    // An OSM place: its own kind, no profile link, no badge, no "Ligar" without a phone.
    expect(osm!.textContent).toContain('Centro de Recolha Oficial de Exemplo');
    expect(osm!.textContent).toContain('Canil municipal · 9 km');
    expect(osm!.querySelector('a[href^="/o/"]')).toBeNull();
    expect(osm!.querySelector('.verified')).toBeNull();
    expect(osm!.querySelector('a[href^="tel:"]')).toBeNull();
    // OSM hours in pt-PT words, never the raw tag.
    expect(osm!.textContent).toContain('Seg–Sex 09:00–19:00 · Sáb 09:00–13:00');
    expect(osm!.textContent).not.toContain('Mo-Fr');

    // Where the distances are from (default: the point the finder sent), and "call first".
    expect(container.querySelector('h4')?.textContent).toBe('Mais perto do local que indicaste');
    expect(text()).toContain(CALL_FIRST);

    const attribution = container.querySelector<HTMLAnchorElement>(
      `a[href="${OSM_COPYRIGHT_URL}"]`,
    );
    expect(attribution?.textContent).toBe(
      '© contribuidores do OpenStreetMap (abre numa nova janela)',
    );
    expect(attribution?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(button(LOCATE)).toBeUndefined();
  });

  it('on the alert page the title says the distances are from where it was last seen', async () => {
    await render({ initial: pageOf(ORG), point: { lat: 41.16, lng: -8.624 }, origin: 'lastSeen' });
    expect(container.querySelector('h4')?.textContent).toBe(
      'Mais perto do último local onde foi visto',
    );
  });

  it('has no attribution for a list of organizations only', async () => {
    await render({ initial: pageOf(ORG) });
    expect(items()).toHaveLength(1);
    expect(container.querySelector(`a[href="${OSM_COPYRIGHT_URL}"]`)).toBeNull();
  });

  it('gives the short advice, without attribution, when nothing is in range', async () => {
    await render({ initial: pageOf() });
    expect(container.querySelector('ol')).toBeNull();
    expect(text()).toContain('Não encontrámos veterinários nem abrigos até 50 km.');
    expect(container.querySelector(`a[href="${OSM_COPYRIGHT_URL}"]`)).toBeNull();
  });

  it('a failed server lookup shows the error, and "Tentar outra vez" asks again for the same point', async () => {
    const point: MapPoint = { lat: 41.16, lng: -8.624 };
    await render({ initial: null, point });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(text()).toContain(ERROR);

    fetchMock.mockResolvedValue(placesAnswer(pageOf(ORG)));
    await click(button('Tentar outra vez'));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe('/api/places/nearby');
    expect(sentBody()).toEqual(point);
    expect(items()).toHaveLength(1);
    expect(text()).not.toContain(ERROR);
  });

  it('starts with only the title, the why and the button, then lists around the visitor', async () => {
    await render({ showLocateButton: true });
    expect(container.querySelector('h3')?.textContent).toBe(TITLE);
    expect(items()).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();

    await click(button(LOCATE));
    expect(text()).toContain('A obter a tua localização…');
    expect(button(LOCATE)?.disabled).toBe(true);

    fetchMock.mockResolvedValue(placesAnswer(pageOf(ORG, OSM)));
    const [onPosition] = getCurrentPosition.mock.calls[0]!;
    await act(async () =>
      onPosition({
        coords: { latitude: 41.157_949_9, longitude: -8.629_149 },
      } as GeolocationPosition),
    );

    // Cut to ~110 m in the browser already; the route handler rounds again.
    expect(sentBody()).toEqual({ lat: 41.158, lng: -8.629 });
    expect(items()).toHaveLength(2);
    expect(container.querySelector('h4')?.textContent).toBe('Mais perto de ti');
    expect(button(LOCATE)?.disabled).toBe(false);
  });

  it('explains a denied location', async () => {
    await render({ showLocateButton: true });
    await click(button(LOCATE));
    const onError = getCurrentPosition.mock.calls[0]![1]!;
    await act(async () => onError({ code: 1 } as GeolocationPositionError));

    expect(text()).toContain(DENIED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains a browser without geolocation', async () => {
    Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
    await render({ showLocateButton: true });
    await click(button(LOCATE));
    expect(text()).toContain(DENIED);
  });

  it('loads by itself when it is given a point, once per point', async () => {
    fetchMock.mockImplementation(async () => placesAnswer(pageOf(OSM)));
    await render({ showLocateButton: true, point: null });
    expect(fetchMock).not.toHaveBeenCalled();

    const point = { lat: 41.15, lng: -8.61 };
    await render({ showLocateButton: true, point });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual(point);
    expect(items()).toHaveLength(1);

    await render({ showLocateButton: true, point: { ...point } });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await render({ showLocateButton: true, point: { lat: 38.72, lng: -9.14 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not reload the server-rendered list for the point it was made for', async () => {
    await render({ initial: pageOf(ORG), point: { lat: 41.16, lng: -8.624 } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(items()).toHaveLength(1);
  });

  it('shows the error and retries when the lookup fails', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ statusCode: 429, code: 'RATE_LIMITED', message: 'x' }), {
        status: 429,
      }),
    );
    await render({ point: { lat: 41.15, lng: -8.61 } });
    expect(text()).toContain(ERROR);

    fetchMock.mockResolvedValueOnce(placesAnswer(pageOf(ORG)));
    await click(button('Tentar outra vez'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(items()).toHaveLength(1);
  });

  it('treats a network failure or an unexpected body as an error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render({ point: { lat: 41.15, lng: -8.61 } });
    expect(text()).toContain(ERROR);

    fetchMock.mockResolvedValueOnce(placesAnswer({ items: 'nope' } as never));
    await click(button('Tentar outra vez'));
    expect(text()).toContain(ERROR);
  });

  it('keeps the list in a polite live region', async () => {
    await render({ initial: pageOf(ORG) });
    expect(container.querySelector('ol')?.closest('[aria-live="polite"]')).not.toBeNull();
  });
});
