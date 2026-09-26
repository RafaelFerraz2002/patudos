import { type MatchReason } from '@patudos/shared';
import { type AlertDto } from '../alerts/dto/alert.dto.js';
import { type FoundReportDto } from '../found/dto/found.dto.js';
import { type Match } from '../generated/prisma/client.js';
import { type MatchDto } from './dto/match.dto.js';

/** `Match.reasons` is written by MatchingService from `MatchResult.reasons`. */
function parseReasons(json: unknown): MatchReason[] {
  return Array.isArray(json) ? (json as MatchReason[]) : [];
}

/** Maps a Match row plus the embedded counterpart (alert or found report). */
export function toMatchDto(
  row: Match,
  embed: { alert?: AlertDto; foundReport?: FoundReportDto },
): MatchDto {
  const dto: MatchDto = {
    id: row.id,
    alertId: row.alertId,
    foundReportId: row.foundReportId,
    strategy: row.strategy,
    score: row.score,
    reasons: parseReasons(row.reasons),
    dismissedAt: row.dismissedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
  if (embed.alert) dto.alert = embed.alert;
  if (embed.foundReport) dto.foundReport = embed.foundReport;
  return dto;
}
