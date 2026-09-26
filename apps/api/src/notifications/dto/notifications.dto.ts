import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ALERT_ZONE_RADIUS_M,
  type AlertZone,
  DEVICE_PLATFORMS,
  NOTIFICATION_TYPES,
  type Notification,
  type NotificationType,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CursorPageDto } from '../../common/pagination/cursor.js';
import { LatLngDto } from '../../posts/dto/post.dto.js';

export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

// ---------- input ----------

/** Mirrors `registerDeviceBodySchema`. */
export class RegisterDeviceDto {
  @ApiProperty({
    minLength: 10,
    maxLength: 200,
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
  })
  @IsString()
  @Length(10, 200)
  expoPushToken!: string;

  @ApiProperty({ enum: DEVICE_PLATFORMS })
  @IsIn(DEVICE_PLATFORMS)
  platform!: DevicePlatform;
}

/** Mirrors `putAlertZoneBodySchema`. */
export class PutAlertZoneDto {
  @ApiPropertyOptional({
    type: LatLngDto,
    description:
      'Stored only after a deterministic ~200 m shift. Omit it to keep the stored point (changing only the radius or the switch); required when there is no zone yet',
  })
  @ValidateIf((_, v: unknown) => v !== undefined)
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto;

  @ApiProperty({
    minimum: ALERT_ZONE_RADIUS_M.min,
    maximum: ALERT_ZONE_RADIUS_M.max,
    example: ALERT_ZONE_RADIUS_M.default,
  })
  @IsInt()
  @Min(ALERT_ZONE_RADIUS_M.min)
  @Max(ALERT_ZONE_RADIUS_M.max)
  radiusM!: number;

  @ApiPropertyOptional({ default: true })
  @ValidateIf((_, v: unknown) => v !== undefined)
  @IsBoolean()
  enabled: boolean = true;
}

/** Mirrors `markNotificationsReadBodySchema`: without `ids`, marks everything read. */
export class MarkNotificationsReadDto {
  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: 100 })
  @ValidateIf((_, v: unknown) => v !== undefined)
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  ids?: string[];
}

// ---------- output ----------

export class AlertZoneDto implements AlertZone {
  @ApiProperty({
    type: LatLngDto,
    description: 'The stored (shifted) point, not the one sent',
  })
  location!: LatLngDto;
  @ApiProperty() radiusM!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty() updatedAt!: string;
}

export class AlertZoneResponseDto {
  @ApiProperty({ type: AlertZoneDto, nullable: true })
  zone!: AlertZoneDto | null;
}

export class NotificationDto implements Notification {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: NOTIFICATION_TYPES }) type!: NotificationType;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Shape per type documented on NOTIFICATION_TYPES',
  })
  payload!: Record<string, unknown>;
  @ApiProperty({ nullable: true, type: String }) readAt!: string | null;
  @ApiProperty() createdAt!: string;
}

export class NotificationPageDto extends CursorPageDto<NotificationDto> {
  @ApiProperty({ type: [NotificationDto] }) declare items: NotificationDto[];
  @ApiProperty() unreadCount!: number;
}

export class UnreadCountDto {
  @ApiProperty() unreadCount!: number;
}
