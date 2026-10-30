import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/auth/index.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AdminStatsDto, AdminStatsQueryDto } from './dto/admin-stats.dto.js';

/** Admin statistics. Role ADMIN only (403 FORBIDDEN otherwise, 401 anonymous). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stats')
export class AdminStatsController {
  constructor(private readonly stats: AdminStatsService) {}

  @Get()
  @ApiOkResponse({
    type: AdminStatsDto,
    description:
      'Counts of the current database state for inclusive Lisbon calendar days (default: the last 30). 422 VALIDATION_ERROR with details[].constraints in format, min, max, order, maxRange',
  })
  get(@Query() query: AdminStatsQueryDto): Promise<AdminStatsDto> {
    return this.stats.get(query);
  }
}
