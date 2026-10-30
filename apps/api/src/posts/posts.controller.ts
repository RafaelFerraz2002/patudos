import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
  OptionalUser,
  Public,
} from '../common/auth/index.js';
import { CreatePostDto, PostDto, UpdatePostDto } from './dto/post.dto.js';
import { PostsService } from './posts.service.js';
import { PostsThrottle } from '../common/throttle.js';

@ApiTags('posts')
@ApiBearerAuth()
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  @PostsThrottle()
  @ApiCreatedResponse({ type: PostDto })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePostDto) {
    return this.posts.create(user.id, dto);
  }

  @Get(':id')
  @Public()
  @ApiOkResponse({ type: PostDto })
  get(@Param('id') id: string, @OptionalUser() viewer: AuthUser | null) {
    return this.posts.get(id, viewer?.id ?? null);
  }

  @Patch(':id')
  @ApiOkResponse({ type: PostDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdatePostDto,
  ) {
    return this.posts.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.posts.remove(user.id, id);
  }

  @Post(':id/like')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Liked (idempotent)' })
  async like(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.posts.like(user.id, id);
  }

  @Delete(':id/like')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Unliked (idempotent)' })
  async unlike(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.posts.unlike(user.id, id);
  }
}
