import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { ReportsThrottle } from '../common/throttle.js';
import { CreateReportDto, CreatedReportDto } from './dto/report.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('moderation')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ReportsThrottle()
  @ApiCreatedResponse({
    type: CreatedReportDto,
    description:
      'Report queued for review. 404 unknown target, 409 already reported by you, 422 own content',
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto) {
    return this.reports.create(user.id, dto);
  }
}
