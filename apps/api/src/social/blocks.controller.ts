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
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { CursorPageDto, CursorQueryDto } from '../common/pagination/cursor.js';
import { PublicUserDto } from '../users/dto/user.dto.js';
import { BlocksService } from './blocks.service.js';

@ApiTags('moderation')
@ApiBearerAuth()
@Controller()
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  @Post('users/:id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description:
      'User blocked (idempotent); follows between the two are removed',
  })
  async block(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.blocks.block(user.id, id);
  }

  @Delete('users/:id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async unblock(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.blocks.unblock(user.id, id);
  }

  @Get('me/blocks')
  @ApiOkResponse({ type: CursorPageDto<PublicUserDto> })
  list(@CurrentUser() user: AuthUser, @Query() query: CursorQueryDto) {
    return this.blocks.listBlocked(user.id, query);
  }
}
