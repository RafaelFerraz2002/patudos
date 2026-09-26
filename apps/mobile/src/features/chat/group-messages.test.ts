import { type Message } from '@patudos/shared';
import { type DayLabels, groupByDay, toChatItems } from './group-messages';

const labels: DayLabels = {
  today: 'Hoje',
  yesterday: 'Ontem',
  date: (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`,
};

// Local-time instants, so the test holds in any time zone.
const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).toISOString();
const msg = (id: string, createdAt: string): Message => ({
  id,
  conversationId: 'c',
  senderId: 's',
  body: id,
  createdAt,
  readAt: null,
});

const NOW = new Date(2026, 8, 26, 15);
// Newest first, as the API returns them.
const messages = [
  msg('t2', at(2026, 9, 26, 14)),
  msg('t1', at(2026, 9, 26, 0)),
  msg('y1', at(2026, 9, 25, 23)),
  msg('o2', at(2026, 9, 20, 10)),
  msg('o1', at(2026, 9, 20, 9)),
];

describe('groupByDay', () => {
  it('groups newest-first messages into today, yesterday and dated sections', () => {
    expect(groupByDay(messages, NOW, labels)).toEqual([
      { key: '2026-09-26', title: 'Hoje', data: [messages[0], messages[1]] },
      { key: '2026-09-25', title: 'Ontem', data: [messages[2]] },
      { key: '2026-09-20', title: '2026-9-20', data: [messages[3], messages[4]] },
    ]);
  });

  it('handles an empty list and the turn of the year', () => {
    expect(groupByDay([], NOW, labels)).toEqual([]);
    const jan1 = new Date(2027, 0, 1, 9);
    const sections = groupByDay([msg('a', at(2026, 12, 31, 22))], jan1, labels);
    expect(sections.map((s) => s.title)).toEqual(['Ontem']);
  });
});

describe('toChatItems', () => {
  it('puts each day separator after its messages (above them in an inverted list)', () => {
    const items = toChatItems(groupByDay(messages, NOW, labels));
    expect(items.map((i) => (i.kind === 'day' ? `[${i.title}]` : i.message.id))).toEqual([
      't2',
      't1',
      '[Hoje]',
      'y1',
      '[Ontem]',
      'o2',
      'o1',
      '[2026-9-20]',
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });
});
