import { describe, expect, it } from 'vitest';
import { sexContext, t } from './i18n';

describe('t', () => {
  it('resolves dotted keys in the pt-PT dictionary', () => {
    expect(t('poster.missing')).toBe('DESAPARECIDO');
    expect(t('animals.species.DOG')).toBe('Cão');
  });

  it('replaces every {{var}}', () => {
    expect(
      t('alerts.detail.shareText', { name: 'Bolinhas', when: 'ontem', url: 'https://x' }),
    ).toBe('Ajuda a encontrar Bolinhas! Visto pela última vez: ontem. https://x');
    expect(t('alerts.detail.rewardValue', { amount: 50 })).toBe('50 € de recompensa');
  });

  it('leaves unknown placeholders untouched', () => {
    expect(t('alerts.detail.rewardValue')).toBe('{{amount}} € de recompensa');
  });

  it('picks key_<context> when it exists and falls back to the key otherwise', () => {
    const vars = { name: 'Mia' };
    expect(t('qr.found.activeAlertBanner', { ...vars, context: sexContext('FEMALE') })).toBe(
      'A Mia está dada como desaparecida',
    );
    expect(t('qr.found.activeAlertBanner', { ...vars, context: sexContext('UNKNOWN') })).toBe(
      'Há um alerta de desaparecimento ativo para Mia',
    );
    expect(t('poster.missing', { context: 'female' })).toBe('DESAPARECIDO');
  });

  it('returns the key when it is missing or not a string', () => {
    expect(t('alerts.detail.nope')).toBe('alerts.detail.nope');
    expect(t('alerts.detail')).toBe('alerts.detail');
  });
});
