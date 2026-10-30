import { formatKm, hasOsmPlaces, oneLineHours } from './format';

describe('place formatting', () => {
  it('distance with one decimal in the app language', () => {
    expect(formatKm(1.2, 'pt-PT')).toBe('1,2');
    expect(formatKm(12, 'pt-PT')).toBe('12');
    expect(formatKm(0.4, 'en')).toBe('0.4');
  });

  it('opening hours on one line', () => {
    expect(oneLineHours('Segunda a sexta: 10h–18h\nSábado: 10h–13h')).toBe(
      'Segunda a sexta: 10h–18h · Sábado: 10h–13h',
    );
    expect(oneLineHours('Mo-Fr 09:00-19:00')).toBe('Mo-Fr 09:00-19:00');
    expect(oneLineHours('  \n ')).toBeNull();
    expect(oneLineHours(null)).toBeNull();
  });

  it('attribution only when an OSM place is listed', () => {
    expect(hasOsmPlaces([{ source: 'ORG' }, { source: 'OSM' }])).toBe(true);
    expect(hasOsmPlaces([{ source: 'ORG' }])).toBe(false);
    expect(hasOsmPlaces([])).toBe(false);
  });
});
