import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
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
import { CursorQueryDto } from '../common/pagination/cursor.js';
import { CommentsService } from './comments.service.js';
import {
  CommentDto,
  CommentPageDto,
  CreateCommentDto,
} from './dto/post.dto.js';
import { CommentsThrottle } from '../common/throttle.js';

@ApiTags('posts')
@ApiBearerAuth()
@Controller('posts/:id/comments')
export class PostCommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get()
  @Public()
  @ApiOkResponse({ type: CommentPageDto })
  list(
    @OptionalUser() viewer: AuthUser | null,
    @Param('id') postId: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.comments.list(viewer?.id ?? null, postId, query);
  }

  @Post()
  @CommentsThrottle()
  @ApiCreatedResponse({ type: CommentDto })
  create(
    @CurrentUser() user: AuthUser,
    @Param('id') postId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.comments.create(user.id, postId, dto);
  }
}

@ApiTags('posts')
@ApiBearerAuth()
@Controller('comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Deleted by the comment author or the post author',
  })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.comments.remove(user.id, id);
  }
}
