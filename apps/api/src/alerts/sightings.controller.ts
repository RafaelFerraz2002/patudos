import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import {
  type AuthUser,
  CurrentUser,
  OptionalUser,
  Public,
} from '../common/auth/index.js';
import { ApiIdempotencyKey, IdempotencyKey } from '../common/idempotency.js';
import { SightingsThrottle } from '../common/throttle.js';
import {
  CreateSightingDto,
  SightingDto,
  SightingPageDto,
  SightingsQueryDto,
} from './dto/sighting.dto.js';
import { SightingsService } from './sightings.service.js';

@ApiTags('alerts')
@ApiBearerAuth()
@Controller('alerts/:id/sightings')
export class SightingsController {
  constructor(private readonly sightings: SightingsService) {}

  @Post()
  @SightingsThrottle()
  @ApiIdempotencyKey()
  @ApiCreatedResponse({ type: SightingDto })
  @ApiOkResponse({ type: SightingDto, description: 'Idempotent replay' })
  async create(
    @CurrentUser() user: AuthUser,
    @Param('id') alertId: string,
    @Body() dto: CreateSightingDto,
    @IdempotencyKey() key: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SightingDto> {
    const { sighting, created } = await this.sightings.create(
      alertId,
      user.id,
      dto,
      { kind: 'SEEN', idemKey: key },
    );
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return sighting;
  }

  @Get()
  @Public()
  @ApiOkResponse({
    type: SightingPageDto,
    description: 'Exact points and contact phones only for the alert owner',
  })
  list(
    @Param('id') alertId: string,
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: SightingsQueryDto,
  ) {
    return this.sightings.list(alertId, viewer?.id ?? null, query);
  }
}
