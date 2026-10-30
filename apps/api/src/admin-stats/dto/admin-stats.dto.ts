import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { type AdminStats, STATS_TIME_ZONE } from '@patudos/shared';
import { IsOptional, IsString } from 'class-validator';

/**
 * Only strings here: the range rules (format, min, max, order, maxRange) live in the shared
 * `resolveStatsRange`, so their stable codes reach `details[].constraints` (as decision 162).
 */
export class AdminStatsQueryDto {
  @ApiPropertyOptional({
    example: '2026-10-01',
    description:
      'First Lisbon calendar day (inclusive, ≥ 2020-01-01). Default: `to` − 29 days',
  })
  @IsOptional()
  // A repeated parameter (?from=a&from=b) arrives as an array: same stable code as a bad date.
  @IsString({ message: 'format' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-10-30',
    description:
      'Last Lisbon calendar day (inclusive, ≤ tomorrow; range ≤ 366 days). Default: today',
  })
  @IsOptional()
  // A repeated parameter (?from=a&from=b) arrives as an array: same stable code as a bad date.
  @IsString({ message: 'format' })
  to?: string;
}

type Stats = AdminStats;
type StatsRange = Stats['range'];
type StatsAlerts = Stats['alerts'];
type StatsSightings = Stats['sightings'];
type StatsNow = Stats['now'];

export class AdminStatsRangeDto implements StatsRange {
  @ApiProperty({ example: '2026-10-01' }) from!: string;
  @ApiProperty({ example: '2026-10-30' }) to!: string;
  @ApiProperty({
    example: 30,
    description: 'Calendar days, both ends included',
  })
  days!: number;
  @ApiProperty({ enum: [STATS_TIME_ZONE] }) timeZone!: typeof STATS_TIME_ZONE;
}

export class AdminStatsAlertsDto implements StatsAlerts {
  @ApiProperty({ description: 'Alerts created in the range (the cohort)' })
  created!: number;
  @ApiProperty({ description: 'Cohort alerts now FOUND' }) found!: number;
  @ApiProperty({ description: 'Cohort alerts now CANCELLED' })
  cancelled!: number;
  @ApiProperty({ description: 'Cohort alerts still ACTIVE' })
  stillActive!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'found / created (0–1, 3 decimals); null without alerts',
  })
  foundRate!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Median hours from creation to FOUND over the cohort (1 decimal); null without FOUND alerts',
  })
  medianHoursToFound!: number | null;
  @ApiProperty({
    description:
      'FOUND alerts resolved in the range, whenever they were created',
  })
  foundInRange!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Median people notified per cohort alert (alerts whose push has not run are ignored)',
  })
  notifiedMedian!: number | null;
}

export class AdminStatsSightingsDto implements StatsSightings {
  @ApiProperty({
    description: 'Sightings (SEEN and HAVE_IT) created in the range',
  })
  created!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Sightings per cohort alert so far, zeros included (1 decimal)',
  })
  perAlertMean!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  perAlertMedian!: number | null;
}

export class AdminStatsNowDto implements StatsNow {
  @ApiProperty({ description: 'ACTIVE alerts right now' })
  activeAlerts!: number;
  @ApiProperty({ description: 'Enabled alert zones with a location right now' })
  activeAlertZones!: number;
}

export class AdminStatsCountDto {
  @ApiProperty({ description: 'Created in the range' }) created!: number;
}

/** Counts of the current database state only: no ids, no per-user rows (decision 197). */
export class AdminStatsDto implements Stats {
  @ApiProperty({ type: AdminStatsRangeDto }) range!: AdminStatsRangeDto;
  @ApiProperty({ example: '2026-10-30T10:00:00.000Z' }) generatedAt!: string;
  @ApiProperty({ type: AdminStatsAlertsDto }) alerts!: AdminStatsAlertsDto;
  @ApiProperty({ type: AdminStatsSightingsDto })
  sightings!: AdminStatsSightingsDto;
  @ApiProperty({ type: AdminStatsNowDto }) now!: AdminStatsNowDto;
  @ApiProperty({ type: AdminStatsCountDto, description: 'New accounts' })
  users!: AdminStatsCountDto;
  @ApiProperty({
    type: AdminStatsCountDto,
    description: 'Found-animal reports',
  })
  foundReports!: AdminStatsCountDto;
  @ApiProperty({ type: AdminStatsCountDto, description: 'Collar QR scans' })
  qrScans!: AdminStatsCountDto;
}
