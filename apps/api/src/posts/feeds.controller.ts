import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
  OptionalUser,
  Public,
} from '../common/auth/index.js';
import { CursorPageDto, CursorQueryDto } from '../common/pagination/cursor.js';
import { NearbyFeedQueryDto, PostDto } from './dto/post.dto.js';
import { FeedsService } from './feeds.service.js';

@ApiTags('posts')
@ApiBearerAuth()
@Controller('feed')
export class FeedsController {
  constructor(private readonly feeds: FeedsService) {}

  @Get('following')
  @ApiOkResponse({
    type: CursorPageDto<PostDto>,
    description: 'Posts of animals you follow plus your own, newest first',
  })
  following(@CurrentUser() user: AuthUser, @Query() query: CursorQueryDto) {
    return this.feeds.following(user.id, query);
  }

  @Get('nearby')
  @Public()
  @ApiOkResponse({
    type: CursorPageDto<PostDto>,
    description:
      'Public posts within radiusKm of (lat, lng), newest first, with distanceKm',
  })
  nearby(
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: NearbyFeedQueryDto,
  ) {
    return this.feeds.nearby(viewer?.id ?? null, query);
  }
}
