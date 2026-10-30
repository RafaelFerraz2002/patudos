import { directionsUrl, displayWebsite, safeWebsite, webDirectionsUrl } from './links';

const point = { lat: 41.1525, lng: -8.6183 };

describe('organization links', () => {
  it('directions open the maps app: geo: on Android, Apple Maps on iOS', () => {
    expect(directionsUrl(point, 'Patas & Co', 'android')).toBe(
      'geo:41.1525,-8.6183?q=41.1525,-8.6183(Patas%20%26%20Co)',
    );
    expect(directionsUrl(point, 'Patas', 'ios')).toBe('maps://?daddr=41.1525,-8.6183&q=Patas');
    expect(webDirectionsUrl(point)).toBe(
      'https://www.openstreetmap.org/directions?to=41.1525,-8.6183',
    );
  });

  it('only http(s) websites are opened', () => {
    expect(safeWebsite('https://example.org/patas')).toBe('https://example.org/patas');
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeWebsite(null)).toBeNull();
    expect(displayWebsite('https://example.org/patas/')).toBe('example.org/patas');
  });
});
