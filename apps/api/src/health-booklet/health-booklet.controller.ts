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
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { HealthThrottle } from '../common/throttle.js';
import {
  CreateHealthEntryDto,
  HealthEntriesQueryDto,
  HealthEntryDto,
  HealthEntryPageDto,
  UpdateHealthEntryDto,
} from './dto/health-booklet.dto.js';
import { HealthBookletService } from './health-booklet.service.js';

/**
 * An animal's health booklet. Owner-only: anyone else (or an unknown id) gets 404
 * ANIMAL_NOT_FOUND; an entry of another animal 404 HEALTH_ENTRY_NOT_FOUND.
 */
@ApiTags('health')
@ApiBearerAuth()
@Controller('animals/:id/health')
export class HealthBookletController {
  constructor(private readonly health: HealthBookletService) {}

  @Get()
  @ApiOkResponse({
    type: HealthEntryPageDto,
    description: 'Newest event first: (date DESC, id DESC)',
  })
  list(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: HealthEntriesQueryDto,
  ) {
    return this.health.list(user.id, id, query);
  }

  @Post()
  @HealthThrottle()
  @ApiCreatedResponse({ type: HealthEntryDto })
  create(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateHealthEntryDto,
  ) {
    return this.health.create(user.id, id, dto);
  }

  @Get(':entryId')
  @ApiOkResponse({ type: HealthEntryDto })
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
  ) {
    return this.health.get(user.id, id, entryId);
  }

  @Patch(':entryId')
  @HealthThrottle()
  @ApiOkResponse({ type: HealthEntryDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
    @Body() dto: UpdateHealthEntryDto,
  ) {
    return this.health.update(user.id, id, entryId, dto);
  }

  @Delete(':entryId')
  @HealthThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
  ): Promise<void> {
    await this.health.remove(user.id, id, entryId);
  }
}
