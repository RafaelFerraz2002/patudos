import { type Alert } from '@patudos/shared';
import { NOTIFIED_POLL_MS, NOTIFIED_WAIT_MS, notifiedPollInterval } from './notified-poll';

const NOW = Date.parse('2026-10-30T12:00:00.000Z');
const alert = (over: Partial<Alert>) =>
  ({
    status: 'ACTIVE',
    isMine: true,
    notifiedCount: null,
    createdAt: new Date(NOW - 10_000).toISOString(),
    ...over,
  }) as Alert;

describe('notifiedPollInterval', () => {
  it('polls my new ACTIVE alert while the count is pending', () => {
    expect(notifiedPollInterval(alert({}), NOW)).toBe(NOTIFIED_POLL_MS);
  });

  it('stops once the count has arrived, even when it is 0', () => {
    expect(notifiedPollInterval(alert({ notifiedCount: 3 }), NOW)).toBe(false);
    expect(notifiedPollInterval(alert({ notifiedCount: 0 }), NOW)).toBe(false);
  });

  it('gives up silently 2 min after creation (the fan-out failed, or an older alert)', () => {
    const created = (ms: number) => new Date(NOW - ms).toISOString();
    expect(notifiedPollInterval(alert({ createdAt: created(NOTIFIED_WAIT_MS - 1) }), NOW)).toBe(
      NOTIFIED_POLL_MS,
    );
    expect(notifiedPollInterval(alert({ createdAt: created(NOTIFIED_WAIT_MS + 1) }), NOW)).toBe(
      false,
    );
  });

  it("never polls someone else's alert, a resolved one or no data", () => {
    expect(notifiedPollInterval(alert({ isMine: false }), NOW)).toBe(false);
    expect(notifiedPollInterval(alert({ status: 'FOUND' }), NOW)).toBe(false);
    expect(notifiedPollInterval(undefined, NOW)).toBe(false);
  });
});
