import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AnimalsController } from './animals.controller.js';
import { AnimalsService } from './animals.service.js';
import { BreedsController } from './breeds.controller.js';
import { BreedsService } from './breeds.service.js';
import { MyAnimalsController } from './my-animals.controller.js';

/** Breeds reference data + animal profiles. */
@Module({
  imports: [UsersModule],
  controllers: [BreedsController, AnimalsController, MyAnimalsController],
  providers: [BreedsService, AnimalsService],
  exports: [AnimalsService, BreedsService],
})
export class AnimalsModule {}
