import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { MatchPageDto, MatchesQueryDto } from './dto/match.dto.js';
import { MatchesQueryService } from './matches-query.service.js';
import { MatchingService } from './matching.service.js';

/** Match lists of each side and dismiss/restore. Registered by FoundModule. */
@ApiTags('matches')
@ApiBearerAuth()
@Controller()
export class MatchesController {
  constructor(
    private readonly queries: MatchesQueryService,
    private readonly matching: MatchingService,
  ) {}

  @Get('alerts/:id/matches')
  @ApiOkResponse({
    type: MatchPageDto,
    description:
      'Alert owner only; each match embeds foundReport (exact location while not dismissed)',
  })
  forAlert(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: MatchesQueryDto,
  ) {
    return this.queries.listForAlert(id, user.id, query);
  }

  @Get('found-reports/:id/matches')
  @ApiOkResponse({
    type: MatchPageDto,
    description: 'Reporter only; each match embeds alert',
  })
  forFound(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: MatchesQueryDto,
  ) {
    return this.queries.listForFound(id, user.id, query);
  }

  @Post('matches/:id/dismiss')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Alert owner or found reporter' })
  dismiss(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.matching.dismiss(user.id, id);
  }

  @Post('matches/:id/restore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Alert owner or found reporter' })
  restore(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.matching.restore(user.id, id);
  }
}
