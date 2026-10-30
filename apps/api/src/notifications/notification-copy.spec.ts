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

  it('ORG_VERIFICATION: approved, or rejected with the reason, in the recipient language', () => {
    const approved = {
      organizationId: 'x',
      name: 'Abrigo X',
      status: 'VERIFIED',
      reason: null,
    };
    expect(pushCopy('ORG_VERIFICATION', approved, 'pt-PT')).toEqual({
      title: 'A tua organização foi verificada',
      body: 'Abrigo X já tem página pública e selo Verificado.',
    });
    expect(pushCopy('ORG_VERIFICATION', approved, 'en').title).toBe(
      'Your organization is verified',
    );
    const rejected = {
      organizationId: 'x',
      name: 'Abrigo X',
      status: 'REJECTED',
      reason: 'Falta a morada completa',
    };
    expect(pushCopy('ORG_VERIFICATION', rejected, 'pt-PT')).toEqual({
      title: 'Pedido de organização não aprovado',
      body: 'Motivo: Falta a morada completa. Podes corrigir e reenviar.',
    });
    // Revoking a verified organization is not a rejected request.
    expect(
      pushCopy(
        'ORG_VERIFICATION',
        { ...rejected, revoked: true, reason: 'Usa o NIF de outra associação' },
        'pt-PT',
      ),
    ).toEqual({
      title: 'A verificação da tua organização foi retirada',
      body: 'Motivo: Usa o NIF de outra associação.',
    });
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

describe('pushCopy HEALTH_REMINDER', () => {
  const payload = {
    animalId: '00000000-0000-4000-8000-000000000002',
    animalName: 'Bolinhas',
    items: [
      {
        entryId: '00000000-0000-4000-8000-000000000001',
        type: 'VACCINE',
        title: 'Raiva',
        dueOn: '2026-11-06',
        milestone: 'DUE',
      },
      {
        entryId: '00000000-0000-4000-8000-000000000003',
        type: 'DEWORMING_INTERNAL',
        title: 'Milbemax',
        dueOn: '2026-11-13',
        milestone: 'EARLY',
      },
    ],
    moreCount: 0,
  };

  it('builds the text from the payload dates and the given day, in pt-PT', () => {
    expect(
      pushCopy('HEALTH_REMINDER', payload, 'pt-PT', { todayIso: '2026-11-06' }),
    ).toEqual({
      title: 'Bolinhas: cuidados de saúde',
      body: 'Vacina (Raiva) — hoje; a seguir: desparasitação interna (Milbemax) — dia 13/11',
    });
  });

  it('in English, and "yesterday" for a catch-up run', () => {
    expect(
      pushCopy('HEALTH_REMINDER', payload, 'en', { todayIso: '2026-11-07' }),
    ).toEqual({
      title: 'Bolinhas: health care',
      body: 'Vaccine (Raiva) — yesterday; coming up: internal deworming (Milbemax) — on 13/11',
    });
  });

  it('falls back to the generic copy for a malformed payload', () => {
    expect(pushCopy('HEALTH_REMINDER', { animalName: 'Mia' }, 'pt-PT')).toEqual(
      {
        title: 'Lembrete de saúde',
        body: 'Lembrete de saúde de Mia',
      },
    );
  });
});
