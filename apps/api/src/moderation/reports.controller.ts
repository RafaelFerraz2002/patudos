import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { CreateReportDto, CreatedReportDto } from './dto/report.dto.js';
import { ReportsService } from './reports.service.js';

/**
 * Reports per minute per IP. Like AuthThrottle, read from the environment when the class is
 * defined (decorators cannot inject ConfigService); the e2e suite raises it before importing the app.
 */
const REPORT_THROTTLE_LIMIT = Number(process.env.THROTTLE_REPORT_LIMIT ?? 10);

@ApiTags('moderation')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: REPORT_THROTTLE_LIMIT, ttl: 60_000 } })
  @ApiCreatedResponse({
    type: CreatedReportDto,
    description:
      'Report queued for review. 404 unknown target, 409 already reported by you, 422 own content',
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto) {
    return this.reports.create(user.id, dto);
  }
}
