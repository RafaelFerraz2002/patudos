import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AnimalsController } from './animals.controller.js';
import { AnimalsService } from './animals.service.js';
import { BreedsController } from './breeds.controller.js';
import { BreedsService } from './breeds.service.js';
import { FollowsController } from './follows.controller.js';
import { FollowsService } from './follows.service.js';
import { MyAnimalsController } from './my-animals.controller.js';

/** Breeds reference data + animal profiles. */
@Module({
  imports: [UsersModule],
  controllers: [
    BreedsController,
    AnimalsController,
    MyAnimalsController,
    FollowsController,
  ],
  providers: [BreedsService, AnimalsService, FollowsService],
  exports: [AnimalsService, BreedsService, FollowsService],
})
export class AnimalsModule {}
