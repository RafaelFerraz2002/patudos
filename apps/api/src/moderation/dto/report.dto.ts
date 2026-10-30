import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type CreateReportBody,
  REPORT_ACTIONS,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  type Report,
  type ResolveReportBody,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';

export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type ReportAction = (typeof REPORT_ACTIONS)[number];

const trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

// ---------- input ----------

export class CreateReportDto implements CreateReportBody {
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  @IsIn(REPORT_TARGET_TYPES)
  targetType!: ReportTargetType;

  @ApiProperty({
    format: 'uuid',
    description:
      'Id of the post/comment/user/animal/…; USER also takes a public organization id (its profile)',
  })
  @IsUUID()
  targetId!: string;

  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS)
  reason!: ReportReason;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(1000)
  details?: string;
}

export class AdminReportsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({ enum: REPORT_STATUSES, default: 'OPEN' })
  @IsOptional()
  @IsIn(REPORT_STATUSES)
  status: ReportStatus = 'OPEN';
}

export class ResolveReportDto implements ResolveReportBody {
  @ApiProperty({
    enum: REPORT_ACTIONS,
    description:
      'DISMISS closes the report; HIDE_CONTENT hides the post/comment; SUSPEND_USER suspends the responsible user. Either way every other OPEN report on the same target is closed too.',
  })
  @IsIn(REPORT_ACTIONS)
  action!: ReportAction;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(500)
  note?: string;
}

// ---------- output ----------

export class CreatedReportDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: REPORT_STATUSES }) status!: ReportStatus;
}

/** Best-effort snapshot of the reported thing, for the moderator. */
export class ReportTargetDto {
  @ApiProperty({
    description:
      'Caption, comment body, display name or animal name (≤ 140 chars)',
  })
  excerpt!: string;
  @ApiProperty({
    type: PublicUserDto,
    nullable: true,
    description: 'Owner/author of the reported content',
  })
  user!: PublicUserDto | null;
  @ApiProperty({
    description:
      'Content already hidden, or (USER/ANIMAL) the responsible user already suspended',
  })
  hidden!: boolean;
}

export class ReportDto implements Report {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: REPORT_TARGET_TYPES }) targetType!: ReportTargetType;
  @ApiProperty({ format: 'uuid' }) targetId!: string;
  @ApiProperty({ enum: REPORT_REASONS }) reason!: ReportReason;
  @ApiProperty({ nullable: true, type: String }) details!: string | null;
  @ApiProperty({ enum: REPORT_STATUSES }) status!: ReportStatus;
  @ApiProperty({ type: PublicUserDto }) reporter!: PublicUserDto;
  @ApiProperty({
    type: ReportTargetDto,
    nullable: true,
    description: 'null when the target has been deleted',
  })
  target!: ReportTargetDto | null;
  @ApiProperty({ nullable: true, type: String, example: 'HIDE_CONTENT: spam' })
  resolution!: string | null;
  @ApiProperty({ nullable: true, type: String }) reviewedAt!: string | null;
  @ApiProperty() createdAt!: string;
}

export class ReportPageDto extends CursorPageDto<ReportDto> {
  @ApiProperty({ type: [ReportDto] }) declare items: ReportDto[];
}
