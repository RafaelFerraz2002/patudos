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
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AUTH_ERROR_CODES } from '@patudos/shared';
import { PasswordService } from '../auth/password.service.js';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { AppError } from '../common/errors/app-error.js';
import { AccountDeleteThrottle } from '../common/throttle.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DeleteMeDto, PrivateUserDto, UpdateMeDto } from './dto/user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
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
  @ApiNoContentResponse({
    description: 'Account and all its data permanently deleted',
  })
  async remove(@CurrentUser() user: AuthUser, @Body() dto: DeleteMeDto) {
    const row = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    // No hash (Google-only account, decision 242) answers like a wrong password.
    if (
      !row.passwordHash ||
      !(await this.passwords.verify(row.passwordHash, dto.password))
    ) {
      throw new AppError(
        AUTH_ERROR_CODES.WRONG_PASSWORD,
        HttpStatus.UNAUTHORIZED,
        'Wrong password',
      );
    }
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
