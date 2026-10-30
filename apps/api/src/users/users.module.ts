import { Module } from '@nestjs/common';
import { ErasureGeoRepository } from './erasure.geo.repository.js';
import { ExportGeoRepository } from './export.geo.repository.js';
import { MeController } from './me.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [MeController],
  providers: [UsersService, ExportGeoRepository, ErasureGeoRepository],
  exports: [UsersService],
})
export class UsersModule {}
