import { addDaysIso, type Notification } from '@patudos/shared';
import { i18n, initI18n } from '@/i18n';
import { notificationText } from './notification-text';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const n = (type: Notification['type'], payload: Record<string, unknown>): Notification => ({
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  type,
  payload,
  readAt: null,
  createdAt: '2026-09-26T10:00:00.000Z',
});
const ALERT = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

beforeAll(() => {
  initI18n();
});

afterEach(async () => {
  await i18n.changeLanguage('pt-PT');
});

const text = (notification: Notification) =>
  notificationText(notification, i18n.t.bind(i18n), i18n.language);

describe('notificationText (pt-PT)', () => {
  it('ORG_VERIFICATION: approved, or rejected with the reason', () => {
    expect(
      text(n('ORG_VERIFICATION', { organizationId: ALERT, status: 'VERIFIED', reason: null })),
    ).toBe('A tua organização foi verificada');
    expect(
      text(
        n('ORG_VERIFICATION', {
          organizationId: ALERT,
          status: 'REJECTED',
          reason: 'Falta a morada completa',
        }),
      ),
    ).toBe(
      'Pedido de organização não aprovado. Motivo: Falta a morada completa. Podes corrigir e reenviar.',
    );
    expect(
      text(
        n('ORG_VERIFICATION', {
          organizationId: ALERT,
          status: 'REJECTED',
          revoked: true,
          reason: 'Usa o NIF de outra associação.',
        }),
      ),
    ).toBe('A verificação da tua organização foi retirada. Motivo: Usa o NIF de outra associação.');
  });

  it('ALERT_NEARBY: name and distance with the locale decimal separator', () => {
    expect(
      text(
        n('ALERT_NEARBY', {
          alertId: ALERT,
          animalName: 'Bolinhas',
          species: 'DOG',
          distanceKm: 1.24,
        }),
      ),
    ).toBe('Bolinhas desapareceu a 1,2 km de ti');
  });

  it('FOUND_NEARBY: translated species in lower case', () => {
    expect(text(n('FOUND_NEARBY', { foundReportId: ALERT, species: 'CAT', distanceKm: 3 }))).toBe(
      'Um gato foi encontrado a 3 km de ti',
    );
  });

  it('SIGHTING and HAVE_IT', () => {
    expect(text(n('SIGHTING', { alertId: ALERT, sightingId: ALERT, animalName: 'Tareco' }))).toBe(
      'Alguém viu Tareco',
    );
    expect(text(n('HAVE_IT', { alertId: ALERT, sightingId: ALERT, animalName: 'Tareco' }))).toBe(
      'Alguém diz ter Tareco',
    );
  });

  it('MATCH: name and score', () => {
    expect(
      text(
        n('MATCH', {
          matchId: ALERT,
          alertId: ALERT,
          foundReportId: ALERT,
          score: 82,
          animalName: 'Bolinhas',
        }),
      ),
    ).toBe('Possível correspondência para Bolinhas (82%)');
  });

  it('MESSAGE: sender and preview', () => {
    expect(
      text(n('MESSAGE', { conversationId: ALERT, fromName: 'Rui', preview: 'Está comigo!' })),
    ).toBe('Rui: Está comigo!');
  });

  it('QR_SCAN: animal name', () => {
    expect(
      text(
        n('QR_SCAN', { animalId: ALERT, scanId: ALERT, animalName: 'Bolinhas', hasContact: true }),
      ),
    ).toBe('Alguém leu o QR de Bolinhas');
  });

  it('HEALTH_REMINDER: built from the payload dates and the day it is read', () => {
    const today = '2026-11-06';
    const payload = {
      animalId: ALERT,
      animalName: 'Bolinhas',
      items: [
        { entryId: ALERT, type: 'VACCINE', title: 'Raiva', dueOn: today, milestone: 'DUE' },
        {
          entryId: ALERT,
          type: 'DEWORMING_INTERNAL',
          title: 'Milbemax',
          dueOn: addDaysIso(today, 7),
          milestone: 'EARLY',
        },
      ],
      moreCount: 0,
    };
    const reminder = n('HEALTH_REMINDER', payload);
    expect(notificationText(reminder, i18n.t.bind(i18n), 'pt-PT', today)).toBe(
      'Bolinhas: cuidados de saúde. Vacina (Raiva) — hoje; a seguir: desparasitação interna (Milbemax) — dia 13/11',
    );
    // Read two days later, the same row no longer says "hoje".
    expect(notificationText(reminder, i18n.t.bind(i18n), 'pt-PT', addDaysIso(today, 2))).toBe(
      'Bolinhas: cuidados de saúde. Vacina (Raiva) — dia 06/11; a seguir: desparasitação interna (Milbemax) — dia 13/11',
    );
  });

  it('HEALTH_REMINDER with a malformed payload: the generic line', () => {
    expect(text(n('HEALTH_REMINDER', { animalId: ALERT, animalName: 'Bolinhas', items: [] }))).toBe(
      'Lembrete de saúde de Bolinhas',
    );
  });

  it('never shows raw placeholders when the payload is incomplete', () => {
    const result = text(n('ALERT_NEARBY', { alertId: ALERT }));
    expect(result).not.toMatch(/\{\{/);
  });
});

describe('notificationText (en)', () => {
  it('formats the distance and species in English', async () => {
    await i18n.changeLanguage('en');
    expect(text(n('FOUND_NEARBY', { species: 'DOG', distanceKm: 0.46 }))).toBe(
      'A dog was found 0.5 km from you',
    );
    expect(
      text(n('ALERT_NEARBY', { animalName: 'Bolinhas', species: 'DOG', distanceKm: 12.06 })),
    ).toBe('Bolinhas went missing 12.1 km from you');
    expect(text(n('QR_SCAN', { animalId: ALERT, scanId: ALERT, animalName: 'Bolinhas' }))).toBe(
      "Someone scanned Bolinhas's QR",
    );
  });
});
