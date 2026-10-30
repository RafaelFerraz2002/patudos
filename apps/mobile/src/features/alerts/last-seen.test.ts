import { initI18n, i18n } from '@/i18n';
import { formatLastSeen } from './last-seen';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

beforeAll(() => {
  initI18n();
});

describe('formatLastSeen (DES-16: the date once)', () => {
  const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

  it('a month ago: "há 30 dias · 26/09, hh:mm" (relative even after a week)', () => {
    const now = new Date(2026, 9, 26, 12, 0);
    const seen = new Date(2026, 8, 26, 2, 13).toISOString();
    expect(formatLastSeen(seen, now, 'pt-PT', t)).toBe('há 30 dias · 26/09, 02:13');
  });

  it('hours ago', () => {
    const now = new Date(2026, 9, 29, 23, 0);
    const seen = new Date(2026, 9, 29, 15, 32).toISOString();
    expect(formatLastSeen(seen, now, 'pt-PT', t)).toBe('há 7 h · 29/10, 15:32');
  });

  it('another year: the year is shown', () => {
    const now = new Date(2027, 0, 2, 12, 0);
    const seen = new Date(2026, 11, 30, 9, 5).toISOString();
    expect(formatLastSeen(seen, now, 'pt-PT', t)).toBe('há 3 dias · 30/12/2026, 09:05');
  });
});
