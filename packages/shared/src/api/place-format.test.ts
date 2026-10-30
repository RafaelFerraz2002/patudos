import { describe, expect, it } from 'vitest';
import {
  formatOsmOpeningHours,
  hasOsmPlaces,
  oneLineHours,
  type OpeningHoursLabels,
  placeHours,
  PLACES_POINT_DECIMALS,
  roundPlacePoint,
} from './place-format.js';

const labels: OpeningHoursLabels = {
  days: {
    Mo: 'Seg',
    Tu: 'Ter',
    We: 'Qua',
    Th: 'Qui',
    Fr: 'Sex',
    Sa: 'Sáb',
    Su: 'Dom',
    PH: 'Feriados',
  },
  open24h: 'Aberto 24 horas',
  allDay: '24 horas',
  closed: 'fechado',
};

describe('roundPlacePoint (R11, decisions 112/125/129)', () => {
  it('cuts both coordinates to 3 decimals (~110 m)', () => {
    expect(PLACES_POINT_DECIMALS).toBe(3);
    expect(roundPlacePoint({ lat: 41.157_949_9, lng: -8.629_149 })).toEqual({
      lat: 41.158,
      lng: -8.629,
    });
    expect(roundPlacePoint({ lat: 0.0004, lng: -0.0006 })).toEqual({ lat: 0, lng: -0.001 });
  });
});

describe('oneLineHours', () => {
  it("joins an organization's lines with ' · '; null when empty", () => {
    expect(oneLineHours('Segunda a sexta: 10h–18h\r\n\n Sábado: 10h–13h ')).toBe(
      'Segunda a sexta: 10h–18h · Sábado: 10h–13h',
    );
    expect(oneLineHours('  \n ')).toBeNull();
    expect(oneLineHours(null)).toBeNull();
  });
});

describe('hasOsmPlaces', () => {
  it('is true when at least one item is from OpenStreetMap', () => {
    expect(hasOsmPlaces([{ source: 'ORG' }, { source: 'OSM' }])).toBe(true);
    expect(hasOsmPlaces([{ source: 'ORG' }])).toBe(false);
    expect(hasOsmPlaces([])).toBe(false);
  });
});

describe('formatOsmOpeningHours', () => {
  const f = (raw: string | null) => formatOsmOpeningHours(raw, labels);

  it('translates the common forms of the seed and of real OSM data', () => {
    expect(f('Mo-Fr 09:00-19:00; Sa 09:00-13:00')).toBe('Seg–Sex 09:00–19:00 · Sáb 09:00–13:00');
    expect(f('Sa-Su 10:00-17:00')).toBe('Sáb–Dom 10:00–17:00');
    expect(f('Mo-Fr 09:00-12:30,14:00-19:00')).toBe('Seg–Sex 09:00–12:30, 14:00–19:00');
    expect(f('Mo,We,Fr 10:00-13:00')).toBe('Seg, Qua, Sex 10:00–13:00');
    expect(f('Mo-Sa 09:00-20:00; Su,PH off')).toBe('Seg–Sáb 09:00–20:00 · Dom, Feriados fechado');
    expect(f('09:00-18:00')).toBe('09:00–18:00');
  });

  it('says "open 24 hours" for 24/7 and for every day 00:00-24:00', () => {
    expect(f('24/7')).toBe('Aberto 24 horas');
    expect(f('Mo-Su 00:00-24:00')).toBe('Aberto 24 horas');
    expect(f('00:00-24:00')).toBe('Aberto 24 horas');
    expect(f('Mo-Fr 08:00-20:00; Sa,Su 00:00-24:00')).toBe(
      'Seg–Sex 08:00–20:00 · Sáb, Dom 24 horas',
    );
    expect(f('Mo-Fr 00:00-24:00')).toBe('Seg–Sex 24 horas');
  });

  it('hides anything it does not understand rather than show raw syntax', () => {
    expect(f('Mo-Fr 09:00-19:00; Jan-Mar off')).toBeNull();
    expect(f('sunrise-sunset')).toBeNull();
    expect(f('Mo-Fr 09:00-19:00 "por marcação"')).toBeNull();
    expect(f('Mo-Fr 9-19')).toBeNull();
    expect(f('  ')).toBeNull();
    expect(f(null)).toBeNull();
  });
});

describe('placeHours', () => {
  it("an organization's own text on one line; an OSM value translated", () => {
    expect(placeHours({ source: 'ORG', openingHours: 'Seg a sex\nSáb' }, labels)).toBe(
      'Seg a sex · Sáb',
    );
    expect(placeHours({ source: 'OSM', openingHours: 'Mo-Su 00:00-24:00' }, labels)).toBe(
      'Aberto 24 horas',
    );
    expect(placeHours({ source: 'OSM', openingHours: null }, labels)).toBeNull();
  });
});
