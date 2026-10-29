import { conversationContext } from './context-title';

const t = (key: string, options?: Record<string, unknown>) =>
  key === 'animals.species.DOG' ? 'Cão' : `${key}${options ? JSON.stringify(options) : ''}`;

describe('conversationContext', () => {
  it('names the animal of an alert', () => {
    expect(
      conversationContext({ contextType: 'ALERT', contextTitle: 'Bolinhas' }, t, 'pt-PT'),
    ).toBe('chat.aboutAlert{"name":"Bolinhas"}');
  });

  it('translates the species code of a found report, in lower case', () => {
    expect(
      conversationContext({ contextType: 'FOUND_REPORT', contextTitle: 'DOG' }, t, 'pt-PT'),
    ).toBe('chat.aboutFound{"species":"cão"}');
  });

  it('names the animal of a QR scan', () => {
    expect(
      conversationContext({ contextType: 'QR_SCAN', contextTitle: 'Bolinhas' }, t, 'pt-PT'),
    ).toBe('chat.aboutQr{"name":"Bolinhas"}');
  });

  it('falls back when the context was deleted (empty title)', () => {
    expect(conversationContext({ contextType: 'ALERT', contextTitle: '' }, t, 'pt-PT')).toBe(
      'chat.alertDeleted',
    );
    expect(conversationContext({ contextType: 'FOUND_REPORT', contextTitle: '' }, t, 'pt-PT')).toBe(
      'chat.foundDeleted',
    );
    expect(conversationContext({ contextType: 'QR_SCAN', contextTitle: '' }, t, 'pt-PT')).toBe(
      'chat.qrDeleted',
    );
  });
});
