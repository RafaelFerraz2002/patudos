import { ApiProperty } from '@nestjs/swagger';
import { type HealthResponse } from '@patudos/shared';

export class HealthDto implements HealthResponse {
  @ApiProperty({ enum: ['ok', 'degraded'] }) status!: 'ok' | 'degraded';
  @ApiProperty() version!: string;
  @ApiProperty() db!: boolean;
  @ApiProperty({ nullable: true, type: String }) postgis!: string | null;
  @ApiProperty() timestamp!: string;
}
