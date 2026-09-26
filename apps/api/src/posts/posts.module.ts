import { Module } from '@nestjs/common';
import { AnimalsModule } from '../animals/animals.module.js';
import { UsersModule } from '../users/users.module.js';
import { AnimalPostsController } from './animal-posts.controller.js';
import {
  CommentsController,
  PostCommentsController,
} from './comments.controller.js';
import { CommentsService } from './comments.service.js';
import { FeedsController } from './feeds.controller.js';
import { FeedsService } from './feeds.service.js';
import { PostsGeoRepository } from './posts.geo.repository.js';
import { PostsController } from './posts.controller.js';
import { PostsService } from './posts.service.js';

/** Posts, likes, comments and feeds (following / nearby). */
@Module({
  imports: [UsersModule, AnimalsModule],
  controllers: [
    PostsController,
    PostCommentsController,
    CommentsController,
    FeedsController,
    AnimalPostsController,
  ],
  providers: [PostsService, CommentsService, FeedsService, PostsGeoRepository],
  exports: [PostsService],
})
export class PostsModule {}
