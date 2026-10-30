import { statsRange } from './stats-queries';

// Jest runs with TZ=America/Sao_Paulo (UTC−3): behind Lisbon, like a phone in the Azores or abroad.
describe('statsRange (decision 228)', () => {
  it('ends on Lisbon today when the phone is still on the day before', () => {
    // 01:30 in Lisbon on 30/10 (WET, UTC+0) is 22:30 on 29/10 in São Paulo.
    const now = new Date('2026-10-30T01:30:00Z');
    expect(statsRange(7, now)).toEqual({ from: '2026-10-24', to: '2026-10-30' });
  });

  it('ends on the phone day when both agree', () => {
    const now = new Date('2026-10-30T15:00:00Z');
    expect(statsRange(30, now)).toEqual({ from: '2026-10-01', to: '2026-10-30' });
  });

  it('spans exactly `days` calendar days', () => {
    const now = new Date('2026-07-15T12:00:00Z');
    expect(statsRange(90, now)).toEqual({ from: '2026-04-17', to: '2026-07-15' });
  });
});
