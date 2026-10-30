import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  COMMON_ERROR_CODES,
  lisbonTodayIso,
  resolveStatsRange,
  STATS_TIME_ZONE,
  type StatsRangeIssue,
  type ValidationIssue,
} from '@patudos/shared';
import { CLOCK, type Clock } from '../common/clock.js';
import { AppError } from '../common/errors/app-error.js';
import { AdminStatsRepository } from './admin-stats.repository.js';
import {
  type AdminStatsDto,
  type AdminStatsQueryDto,
} from './dto/admin-stats.dto.js';

/** Same shape as the ValidationPipe's 422: one `{ field, constraints }` per field. */
function validationError(issues: StatsRangeIssue[]): AppError {
  const byField = new Map<string, string[]>();
  for (const i of issues) {
    byField.set(i.field, [...(byField.get(i.field) ?? []), i.constraint]);
  }
  const details: ValidationIssue[] = [...byField].map(
    ([field, constraints]) => ({ field, constraints }),
  );
  return new AppError(
    COMMON_ERROR_CODES.VALIDATION_ERROR,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Validation failed',
    details,
  );
}

/** null for "no data" (null, NaN): a median of 0 h would be a lie (decision 195). */
const round = (value: number | null, decimals: number): number | null => {
  if (value === null || !Number.isFinite(value)) return null;
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};

/**
 * Admin statistics (item 5): resolves the Lisbon range, reads one row of counts and rounds.
 * No cache: an admin query, a few times a day (decision 195).
 */
@Injectable()
export class AdminStatsService {
  constructor(
    private readonly repo: AdminStatsRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(query: AdminStatsQueryDto): Promise<AdminStatsDto> {
    const now = this.clock.now();
    const resolved = resolveStatsRange(query, lisbonTodayIso(now));
    if ('issues' in resolved) throw validationError(resolved.issues);
    const { from, to, days } = resolved.range;
    const r = await this.repo.read(from, to);
    return {
      range: { from, to, days, timeZone: STATS_TIME_ZONE },
      generatedAt: now.toISOString(),
      alerts: {
        created: r.alertsCreated,
        found: r.alertsFound,
        cancelled: r.alertsCancelled,
        stillActive: r.alertsStillActive,
        foundRate: r.alertsCreated
          ? round(r.alertsFound / r.alertsCreated, 3)
          : null,
        medianHoursToFound: round(r.medianHoursToFound, 1),
        foundInRange: r.alertsFoundInRange,
        notifiedMedian: round(r.notifiedMedian, 1),
      },
      sightings: {
        created: r.sightingsCreated,
        perAlertMean: round(r.sightingsPerAlertMean, 1),
        perAlertMedian: round(r.sightingsPerAlertMedian, 1),
      },
      now: {
        activeAlerts: r.activeAlertsNow,
        activeAlertZones: r.activeAlertZonesNow,
      },
      users: { created: r.usersCreated },
      foundReports: { created: r.foundReportsCreated },
      qrScans: { created: r.qrScansCreated },
    };
  }
}
