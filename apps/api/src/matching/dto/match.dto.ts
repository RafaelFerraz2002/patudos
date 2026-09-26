import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  MATCH_REASON_CODES,
  type Match,
  type MatchReasonCode,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { AlertDto } from '../../alerts/dto/alert.dto.js';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { FoundReportDto } from '../../found/dto/found.dto.js';

// ---------- output ----------

export class MatchReasonDto {
  @ApiProperty({
    enum: MATCH_REASON_CODES,
    description: 'i18n key `matches.reasons.<code>`',
  })
  code!: MatchReasonCode;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    example: { km: 1.2 },
  })
  params?: Record<string, string | number>;
}

export class MatchDto implements Match {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) alertId!: string;
  @ApiProperty({ format: 'uuid' }) foundReportId!: string;
  @ApiProperty({ example: 'rules-v1' }) strategy!: string;
  @ApiProperty({ minimum: 0, maximum: 100 }) score!: number;
  @ApiProperty({ type: [MatchReasonDto] }) reasons!: MatchReasonDto[];
  @ApiProperty({ nullable: true, type: String }) dismissedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiPropertyOptional({
    type: AlertDto,
    description: 'Embedded in the found report’s matches',
  })
  alert?: AlertDto;
  @ApiPropertyOptional({
    type: FoundReportDto,
    description: 'Embedded in the alert’s matches (exact location)',
  })
  foundReport?: FoundReportDto;
}

export class MatchPageDto extends CursorPageDto<MatchDto> {
  @ApiProperty({ type: [MatchDto] }) declare items: MatchDto[];
}

export class CreateFoundReportResponseDto {
  @ApiProperty({ type: FoundReportDto }) report!: FoundReportDto;
  @ApiProperty({
    type: [MatchDto],
    description:
      'Computed synchronously, best score first; each embeds `alert`',
  })
  matches!: MatchDto[];
}

// ---------- input ----------

export class MatchesQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Also list dismissed matches',
  })
  @IsOptional()
  // Read the raw query string: implicit conversion would turn 'false' into true.
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    return raw === 'true' ? true : raw === 'false' ? false : raw;
  })
  @IsBoolean()
  includeDismissed: boolean = false;
}
