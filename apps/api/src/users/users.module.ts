import { Module } from '@nestjs/common';
import { ExportGeoRepository } from './export.geo.repository.js';
import { MeController } from './me.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [MeController],
  providers: [UsersService, ExportGeoRepository],
  exports: [UsersService],
})
export class UsersModule {}
