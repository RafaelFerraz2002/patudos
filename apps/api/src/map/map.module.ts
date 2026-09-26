import { Module } from '@nestjs/common';
import { MapController } from './map.controller.js';
import { MapGeoRepository } from './map.geo.repository.js';
import { MapService } from './map.service.js';

/** The lost & found map: one bbox query over alerts, found reports and sightings. */
@Module({
  controllers: [MapController],
  providers: [MapService, MapGeoRepository],
})
export class MapModule {}
