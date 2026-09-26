import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser, Roles } from '../common/auth/index.js';
import {
  AdminReportsQueryDto,
  ReportDto,
  ReportPageDto,
  ResolveReportDto,
} from './dto/report.dto.js';
import { ReportsService } from './reports.service.js';

/** Moderation queue. Every route needs role ADMIN (RolesGuard → 403 FORBIDDEN otherwise). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOkResponse({
    type: ReportPageDto,
    description: 'Reports with the given status (default OPEN), newest first',
  })
  list(@Query() query: AdminReportsQueryDto) {
    return this.reports.list(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: ReportDto })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.reports.get(id);
  }

  @Patch(':id')
  @ApiOkResponse({
    type: ReportDto,
    description:
      'Resolves the report and every other OPEN report on the same target. 409 already resolved, 422 INVALID_ACTION when the action does not fit the target',
  })
  resolve(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveReportDto,
  ) {
    return this.reports.resolve(admin.id, id, dto);
  }
}
