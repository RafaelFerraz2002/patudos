import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { FoundReportPageDto, MyFoundReportsQueryDto } from './dto/found.dto.js';
import { FoundService } from './found.service.js';

@ApiTags('found-reports')
@ApiBearerAuth()
@Controller('me/found-reports')
export class MyFoundController {
  constructor(private readonly found: FoundService) {}

  @Get()
  @ApiOkResponse({
    type: FoundReportPageDto,
    description:
      'Your found reports (every status unless filtered), newest first',
  })
  list(@CurrentUser() user: AuthUser, @Query() query: MyFoundReportsQueryDto) {
    return this.found.listMine(user.id, query);
  }
}
