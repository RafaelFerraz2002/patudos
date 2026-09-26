import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, OptionalUser, Public } from '../common/auth/index.js';
import { CursorPageDto, CursorQueryDto } from '../common/pagination/cursor.js';
import { PostDto } from './dto/post.dto.js';
import { PostsService } from './posts.service.js';

/** The grid on an animal's profile. Lives here (not in AnimalsModule) because it is a post read. */
@ApiTags('posts')
@ApiBearerAuth()
@Controller('animals/:id/posts')
export class AnimalPostsController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  @Public()
  @ApiOkResponse({
    type: CursorPageDto<PostDto>,
    description: 'Posts tagged with this animal that the viewer may see',
  })
  list(
    @OptionalUser() viewer: AuthUser | null,
    @Param('id') animalId: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.posts.listForAnimal(viewer?.id ?? null, animalId, query);
  }
}
