import { AppError } from '../common/errors/app-error.js';
import {
  type AdminStatsRepository,
  type AdminStatsRow,
} from './admin-stats.repository.js';
import { AdminStatsService } from './admin-stats.service.js';

const NOW = new Date('2026-10-30T10:00:00.000Z');

function row(over: Partial<AdminStatsRow> = {}): AdminStatsRow {
  return {
    alertsCreated: 0,
    alertsFound: 0,
    alertsCancelled: 0,
    alertsStillActive: 0,
    medianHoursToFound: null,
    alertsFoundInRange: 0,
    notifiedMedian: null,
    sightingsCreated: 0,
    sightingsPerAlertMean: null,
    sightingsPerAlertMedian: null,
    activeAlertsNow: 0,
    activeAlertZonesNow: 0,
    usersCreated: 0,
    foundReportsCreated: 0,
    qrScansCreated: 0,
    ...over,
  };
}

function setup(r: AdminStatsRow) {
  const repo = { read: vi.fn(async () => r) };
  const service = new AdminStatsService(
    repo as unknown as AdminStatsRepository,
    { now: () => NOW },
  );
  return { repo, service };
}

describe('AdminStatsService', () => {
  it('resolves the default range from the clock (Lisbon days) and passes it to the repository', async () => {
    const { repo, service } = setup(row());
    const stats = await service.get({});
    expect(repo.read).toHaveBeenCalledWith('2026-10-01', '2026-10-30');
    expect(stats.range).toEqual({
      from: '2026-10-01',
      to: '2026-10-30',
      days: 30,
      timeZone: 'Europe/Lisbon',
    });
    expect(stats.generatedAt).toBe(NOW.toISOString());
  });

  it('never reports 0 for "no data": empty cohort → null rates and medians', async () => {
    const { service } = setup(
      row({
        medianHoursToFound: Number.NaN,
        sightingsPerAlertMedian: null,
      }),
    );
    const stats = await service.get({ from: '2024-07-01', to: '2024-07-31' });
    expect(stats.alerts).toEqual({
      created: 0,
      found: 0,
      cancelled: 0,
      stillActive: 0,
      foundRate: null,
      medianHoursToFound: null,
      foundInRange: 0,
      notifiedMedian: null,
    });
    expect(stats.sightings).toEqual({
      created: 0,
      perAlertMean: null,
      perAlertMedian: null,
    });
  });

  it('rounds the rate to 3 decimals and hours and means to 1', async () => {
    const { service } = setup(
      row({
        alertsCreated: 3,
        alertsFound: 2,
        alertsCancelled: 1,
        medianHoursToFound: 12.345678,
        notifiedMedian: 5.5,
        sightingsCreated: 7,
        sightingsPerAlertMean: 2.3333333,
        sightingsPerAlertMedian: 2,
        activeAlertsNow: 4,
        activeAlertZonesNow: 9,
        usersCreated: 11,
        foundReportsCreated: 2,
        qrScansCreated: 1,
        alertsFoundInRange: 3,
      }),
    );
    const stats = await service.get({ from: '2024-07-01', to: '2024-07-31' });
    expect(stats.alerts.foundRate).toBe(0.667);
    expect(stats.alerts.medianHoursToFound).toBe(12.3);
    expect(stats.alerts.notifiedMedian).toBe(5.5);
    expect(stats.alerts.foundInRange).toBe(3);
    expect(stats.sightings).toEqual({
      created: 7,
      perAlertMean: 2.3,
      perAlertMedian: 2,
    });
    expect(stats.now).toEqual({ activeAlerts: 4, activeAlertZones: 9 });
    expect(stats.users).toEqual({ created: 11 });
    expect(stats.foundReports).toEqual({ created: 2 });
    expect(stats.qrScans).toEqual({ created: 1 });
  });

  it('throws 422 VALIDATION_ERROR with the range issues as details, without querying', async () => {
    const { repo, service } = setup(row());
    const err = await service
      .get({ from: '2024-07-02', to: 'x' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).getStatus()).toBe(422);
    expect((err as AppError).code).toBe('VALIDATION_ERROR');
    expect((err as AppError).details).toEqual([
      { field: 'to', constraints: ['format'] },
    ]);
    expect(repo.read).not.toHaveBeenCalled();
  });
});
