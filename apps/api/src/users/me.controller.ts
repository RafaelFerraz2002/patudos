import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service.js';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { AccountDeleteThrottle } from '../common/throttle.js';
import { DeleteMeDto, PrivateUserDto, UpdateMeDto } from './dto/user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PrivateUserDto })
  me(@CurrentUser() user: AuthUser) {
    return this.users.getPrivate(user.id);
  }

  @Patch()
  @ApiOkResponse({ type: PrivateUserDto })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(user.id, dto);
  }

  @Delete()
  @AccountDeleteThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete the account',
    description:
      'Confirm with exactly one of `password` or `googleIdToken` (a token of the linked Google account)',
  })
  @ApiNoContentResponse({
    description: 'Account and all its data permanently deleted',
  })
  @ApiUnauthorizedResponse({
    description:
      'WRONG_PASSWORD, INVALID_GOOGLE_TOKEN or GOOGLE_ACCOUNT_MISMATCH',
  })
  @ApiNotFoundResponse({
    description: 'GOOGLE_SIGN_IN_DISABLED (googleIdToken while Google is off)',
  })
  async remove(@CurrentUser() user: AuthUser, @Body() dto: DeleteMeDto) {
    await this.auth.confirmIdentity(user.id, dto);
    await this.users.deleteAccount(user.id);
  }

  @Get('export')
  @Header('Content-Disposition', 'attachment; filename="patudos-export.json"')
  @ApiOkResponse({
    description: 'All personal data as JSON (GDPR portability)',
  })
  export(@CurrentUser() user: AuthUser) {
    return this.users.exportData(user.id);
  }
}
