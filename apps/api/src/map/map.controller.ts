import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, OptionalUser, Public } from '../common/auth/index.js';
import { MapQueryDto, MapResponseDto } from './dto/map.dto.js';
import { MapService } from './map.service.js';

@ApiTags('map')
@Controller('map')
export class MapController {
  constructor(private readonly map: MapService) {}

  @Get()
  @Public()
  @ApiOkResponse({
    type: MapResponseDto,
    description:
      'ACTIVE alerts, OPEN found reports and sightings of ACTIVE alerts inside the bbox, newest first; then verified organizations (ORG, own cap of 100)',
  })
  items(
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: MapQueryDto,
  ): Promise<MapResponseDto> {
    return this.map.items(query, viewer?.id ?? null);
  }
}
