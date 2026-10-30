import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { BlocksModule } from '../social/blocks.module.js';
import { PlacesController } from './places.controller.js';
import { PlacesGeoRepository } from './places.geo.repository.js';
import { PlacesService } from './places.service.js';

/**
 * Found-animal guidance: `GET /places/nearby`. The OpenStreetMap import (places/import) is a
 * script run by hand — no module imports it.
 */
@Module({
  imports: [OrganizationsModule, BlocksModule],
  controllers: [PlacesController],
  providers: [PlacesService, PlacesGeoRepository],
  exports: [PlacesGeoRepository],
})
export class PlacesModule {}
