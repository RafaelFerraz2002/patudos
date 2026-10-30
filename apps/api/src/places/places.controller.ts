import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, OptionalUser, Public } from '../common/auth/index.js';
import { PlacesThrottle } from '../common/throttle.js';
import { NearbyPlacePageDto, NearbyPlacesQueryDto } from './dto/places.dto.js';
import { PlacesService } from './places.service.js';

/**
 * Found-animal guidance ("Leva-o a um veterinário"). Anonymous allowed (the web calls it with
 * the proxy headers, so the limit counts per visitor); with a session, organizations blocked
 * either way are left out (decision 74).
 */
@ApiTags('places')
@Public()
@PlacesThrottle()
@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get('nearby')
  @ApiOkResponse({
    type: NearbyPlacePageDto,
    description:
      'OpenStreetMap vets/shelters/kennels and verified organizations within radiusKm, nearest first',
  })
  nearby(
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: NearbyPlacesQueryDto,
  ): Promise<NearbyPlacePageDto> {
    return this.places.nearby(query, viewer?.id ?? null);
  }
}
