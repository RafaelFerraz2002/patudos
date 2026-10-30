import { placeHours } from '@patudos/shared';
import { i18n, initI18n } from '@/i18n';
import { formatKm, hoursLabels } from './format';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

beforeAll(() => initI18n());

describe('place formatting', () => {
  it('distance with one decimal in the app language', () => {
    expect(formatKm(1.2, 'pt-PT')).toBe('1,2');
    expect(formatKm(12, 'pt-PT')).toBe('12');
    expect(formatKm(0.4, 'en')).toBe('0.4');
  });

  it('OSM opening hours in the app language through the shared formatter', () => {
    const labels = hoursLabels(i18n.t.bind(i18n));
    expect(placeHours({ source: 'OSM', openingHours: 'Mo-Fr 09:00-19:00' }, labels)).toBe(
      'Seg–Sex 09:00–19:00',
    );
    expect(placeHours({ source: 'OSM', openingHours: 'Mo-Su 00:00-24:00' }, labels)).toBe(
      'Aberto 24 horas',
    );
  });
});
