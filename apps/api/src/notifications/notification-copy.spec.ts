import { interpolate, pushCopy } from './notification-copy.js';

describe('pushCopy', () => {
  it('renders pt-PT title and body with the payload', () => {
    expect(
      pushCopy(
        'ALERT_NEARBY',
        { animalName: 'Bolinhas', distanceKm: 1.2, alertId: 'x' },
        'pt-PT',
      ),
    ).toEqual({
      title: 'Animal desaparecido perto de ti',
      body: 'Bolinhas desapareceu a 1.2 km de ti',
    });
  });

  it('renders English copy', () => {
    expect(
      pushCopy('MESSAGE', { fromName: 'Rui', preview: 'Hello' }, 'en'),
    ).toEqual({ title: 'New message', body: 'Rui: Hello' });
  });

  it('translates a species code in the payload into the recipient language', () => {
    const payload = { foundReportId: 'x', species: 'DOG', distanceKm: 0.8 };
    expect(pushCopy('FOUND_NEARBY', payload, 'pt-PT').body).toBe(
      'Um cão foi encontrado a 0.8 km de ti',
    );
    expect(pushCopy('FOUND_NEARBY', payload, 'en').body).toBe(
      'A dog was found 0.8 km from you',
    );
    // The stored payload keeps the raw code.
    expect(payload.species).toBe('DOG');
  });

  it('leaves unknown species values untouched', () => {
    expect(
      pushCopy('FOUND_NEARBY', { species: 'Dragon', distanceKm: 1 }, 'en').body,
    ).toBe('A Dragon was found 1 km from you');
  });

  it('renders missing params as an empty string', () => {
    expect(pushCopy('SIGHTING', {}, 'pt-PT').body).toBe('Alguém viu ');
  });
});

describe('interpolate', () => {
  it('replaces every {{key}}, tolerating spaces, and stringifies values', () => {
    expect(interpolate('{{a}}-{{ b }}-{{a}}-{{c}}', { a: 1, b: 'x' })).toBe(
      '1-x-1-',
    );
  });
});
