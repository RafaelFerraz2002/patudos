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
