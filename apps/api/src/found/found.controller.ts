import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import {
  type AuthUser,
  CurrentUser,
  OptionalUser,
  Public,
} from '../common/auth/index.js';
import { ApiIdempotencyKey, IdempotencyKey } from '../common/idempotency.js';
import { FoundThrottle } from '../common/throttle.js';
import { CreateFoundReportResponseDto } from '../matching/dto/match.dto.js';
import { MatchesQueryService } from '../matching/matches-query.service.js';
import {
  CreateFoundReportDto,
  FoundReportDto,
  FoundReportPageDto,
  NearbyFoundQueryDto,
  UpdateFoundReportDto,
} from './dto/found.dto.js';
import { FoundService } from './found.service.js';

@ApiTags('found-reports')
@ApiBearerAuth()
@Controller('found-reports')
export class FoundController {
  constructor(
    private readonly found: FoundService,
    private readonly matches: MatchesQueryService,
  ) {}

  @Post()
  @FoundThrottle()
  @ApiIdempotencyKey()
  @ApiCreatedResponse({
    type: CreateFoundReportResponseDto,
    description: 'The report plus the matches computed synchronously',
  })
  @ApiOkResponse({
    type: CreateFoundReportResponseDto,
    description: 'Idempotent replay',
  })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateFoundReportDto,
    @IdempotencyKey() key: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateFoundReportResponseDto> {
    const { report, matches, created } = await this.found.create(
      user.id,
      dto,
      key,
    );
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return { report, matches: await this.matches.withAlerts(matches, user.id) };
  }

  // Declared before ':id' so "nearby" is not taken for an id.
  @Get('nearby')
  @Public()
  @ApiOkResponse({
    type: FoundReportPageDto,
    description:
      'OPEN reports within radiusKm of (lat, lng), newest first, with distanceKm (public points)',
  })
  nearby(
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: NearbyFoundQueryDto,
  ) {
    return this.found.listNearby(query, viewer?.id ?? null);
  }

  @Get(':id')
  @Public()
  @ApiOkResponse({
    type: FoundReportDto,
    description: 'Resolved reports: reporter only',
  })
  get(@Param('id') id: string, @OptionalUser() viewer: AuthUser | null) {
    return this.found.get(id, viewer?.id ?? null);
  }

  @Patch(':id')
  @ApiOkResponse({ type: FoundReportDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateFoundReportDto,
  ) {
    return this.found.update(user.id, id, dto);
  }
}
