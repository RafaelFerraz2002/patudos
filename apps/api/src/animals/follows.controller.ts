import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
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
import { CursorPageDto, CursorQueryDto } from '../common/pagination/cursor.js';
import { PublicUserDto } from '../users/dto/user.dto.js';
import { FollowsService } from './follows.service.js';

@ApiTags('animals')
@ApiBearerAuth()
@Controller('animals/:id')
export class FollowsController {
  constructor(private readonly follows: FollowsService) {}

  @Post('follow')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Now following (idempotent)' })
  async follow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.follows.follow(user.id, id);
  }

  @Delete('follow')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async unfollow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.follows.unfollow(user.id, id);
  }

  @Get('followers')
  @Public()
  @ApiOkResponse({ type: CursorPageDto<PublicUserDto> })
  followers(
    @OptionalUser() viewer: AuthUser | null,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.follows.followers(viewer?.id ?? null, id, query);
  }
}
